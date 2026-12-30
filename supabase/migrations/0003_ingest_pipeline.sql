-- Telekoms Wireless CRM — Batch 3: atomic lead ingestion pipeline (additive, idempotent).
-- Run AFTER 0002_batch2.sql, in the Supabase SQL Editor.
-- The demo UI, and later production n8n + Meta webhooks, all call the SAME
-- public.ingest_lead_event RPC so idempotency, repeat-phone suppression and
-- message_log queuing live in ONE atomic place.

-- ---------------------------------------------------------------------------
-- Column: repeat-enquiry flag
-- ---------------------------------------------------------------------------
alter table public.leads add column if not exists is_repeat_enquiry boolean not null default false;

-- ---------------------------------------------------------------------------
-- Shared phone normaliser (used by trigger AND the RPC pre-checks)
-- ---------------------------------------------------------------------------
create or replace function public.normalise_sa_phone(p_phone text)
returns text
language sql
immutable
as $$
  select nullif(
    case
      when regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g') ~ '^0[0-9]{9,}$'
        then '27' || substr(regexp_replace(p_phone, '[^0-9]', '', 'g'), 2)
      else regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')
    end,
    '');
$$;

-- ---------------------------------------------------------------------------
-- Trigger: use the shared normaliser (keeps phone_key consistent with RPC)
-- ---------------------------------------------------------------------------
create or replace function public.leads_before_write()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.phone_key := public.normalise_sa_phone(new.phone);

  new.updated_at := now();

  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
    if new.stage = 'Lost' and btrim(new.lost_reason_code) = '' then
      raise exception 'A lost reason is required when marking a lead as Lost.';
    end if;
    if new.stage = 'Active' and new.activated_at is null then
      new.activated_at := now();
    end if;
  elsif tg_op = 'UPDATE' then
    new.version := old.version + 1;
    -- soft delete / restore restricted to manager & admin
    if new.deleted_at is distinct from old.deleted_at
       and not public.is_manager_or_admin() then
      raise exception 'Only a manager or admin can delete or restore leads.';
    end if;
    if new.stage = 'Active' and old.stage is distinct from 'Active' and new.activated_at is null then
      new.activated_at := now();
    end if;
    if new.stage = 'Lost' and btrim(new.lost_reason_code) = '' then
      raise exception 'A lost reason is required when marking a lead as Lost.';
    end if;
    if new.stage is distinct from 'Lost' and old.stage = 'Lost' then
      new.lost_reason_code := '';
      new.lost_reason_note := '';
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: ingest a lead event atomically (idempotent, repeat-aware)
-- ---------------------------------------------------------------------------
create or replace function public.ingest_lead_event(
  p_event_key    text,
  p_leadgen_id   text,
  p_full_name    text,
  p_phone        text,
  p_email        text default '',
  p_suburb       text default '',
  p_package      text default '',
  p_campaign     text default 'Meta demo campaign'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_id      uuid;
  v_lead          public.leads%rowtype;
  v_phone_key     text;
  v_existing_id   uuid;
  v_leadgen_id    text;
  v_msg_id        uuid;
  v_msg_queued    boolean := false;
begin
  -- Authorisation: staff (browser demo button) or service_role (n8n), nothing else.
  if not (public.is_active_staff() or auth.role() = 'service_role') then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  if p_event_key is null or btrim(p_event_key) = '' then
    raise exception 'p_event_key is required';
  end if;
  if (p_phone is null or btrim(p_phone) = '')
     and (p_full_name is null or btrim(p_full_name) = '') then
    raise exception 'A phone number or full name is required';
  end if;

  -- IDEMPOTENCY STEP 1: exact event retry -> ignore, no lead, no WhatsApp row.
  insert into public.webhook_events (event_key, source, status, payload)
  values (btrim(p_event_key), 'meta_demo', 'received',
          jsonb_build_object('leadgen_id', p_leadgen_id, 'phone', p_phone))
  on conflict (event_key) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return jsonb_build_object(
      'outcome', 'duplicate_event',
      'inserted', false,
      'message', 'Duplicate event ignored. No extra lead and no WhatsApp action.');
  end if;

  v_phone_key := public.normalise_sa_phone(p_phone);

  -- REPEAT-PHONE CHECK (non-deleted lead with same normalised phone).
  v_existing_id := null;
  if v_phone_key is not null then
    select id into v_existing_id
    from public.leads
    where deleted_at is null and phone_key = v_phone_key
    limit 1;
  end if;

  -- Stable leadgen_id (default when blank).
  v_leadgen_id := nullif(btrim(coalesce(p_leadgen_id, '')), '');
  if v_leadgen_id is null then
    v_leadgen_id := 'sim_' || gen_random_uuid()::text;
  end if;

  -- If this leadgen_id was already ingested, mark event processed and treat as duplicate.
  if exists (select 1 from public.leads where leadgen_id = v_leadgen_id) then
    update public.webhook_events
    set status = 'processed', processed_at = now()
    where id = v_event_id;
    return jsonb_build_object(
      'outcome', 'duplicate_event',
      'inserted', false,
      'message', 'Duplicate event ignored. No extra lead and no WhatsApp action.');
  end if;

  insert into public.leads (
    leadgen_id, full_name, phone, email, suburb, package,
    source, campaign, stage, is_repeat_enquiry, next_follow_up
  ) values (
    v_leadgen_id,
    btrim(coalesce(p_full_name, '')),
    btrim(coalesce(p_phone, '')),
    btrim(coalesce(p_email, '')),
    btrim(coalesce(p_suburb, '')),
    btrim(coalesce(p_package, '')),
    'Meta ad',
    btrim(coalesce(nullif(btrim(p_campaign), ''), 'Meta demo campaign')),
    'New lead',
    (v_existing_id is not null),
    CURRENT_DATE + 1
  ) returning * into v_lead;

  -- WHATSAPP DECISION: first-time enquiry with a phone number -> queue simulated
  -- welcome. Repeat enquiry -> suppress (no message_log row).
  if not v_lead.is_repeat_enquiry and v_phone_key is not null then
    insert into public.message_log (lead_id, direction, provider, template_name, status)
    values (v_lead.id, 'outbound', 'simulation', 'SIMULATED_welcome_coverage_v1', 'queued')
    returning id into v_msg_id;
    v_msg_queued := true;
  end if;

  update public.webhook_events
  set status = 'processed', processed_at = now()
  where id = v_event_id;

  return jsonb_build_object(
    'outcome', case when v_lead.is_repeat_enquiry then 'repeat_enquiry' else 'created' end,
    'inserted', true,
    'lead_id', v_lead.id,
    'full_name', v_lead.full_name,
    'phone', v_lead.phone,
    'is_repeat_enquiry', v_lead.is_repeat_enquiry,
    'whatsapp_queued', v_msg_queued,
    'message_log_id', v_msg_id,
    'message', case
      when v_lead.is_repeat_enquiry
        then 'Repeat enquiry recorded (existing lead matched by phone). Simulated welcome WhatsApp suppressed — the lead is already in the CRM pipeline.'
      when v_msg_queued
        then 'New lead created. Simulated welcome WhatsApp queued (provider = simulation — not a real WhatsApp send).'
      else
        'New lead created. No phone number, so no WhatsApp action was queued.'
    end);
end;
$$;

revoke all on function public.ingest_lead_event(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.ingest_lead_event(text, text, text, text, text, text, text, text) to authenticated, service_role;

-- NOTE: RLS stays enabled on message_log / webhook_events with SELECT-only
-- client policies (0002). All writes go through this guarded RPC or
-- service_role, so no new table policies are added here.
