-- Telekoms Wireless CRM — Batch 2 (additive, idempotent).
-- Run AFTER 0001_initial_schema.sql, in the Supabase SQL Editor.

-- Safety repair: ensure campaign column exists (harmless if already present).
alter table public.leads add column if not exists campaign text not null default '';

-- ---------------------------------------------------------------------------
-- Role model: readers (incl. viewer) vs writers, no RLS recursion
-- ---------------------------------------------------------------------------

create or replace function public.can_read_leads()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and active = true
      and role in ('admin','manager','agent','viewer')
  );
$$;

-- is_active_staff: write-capable roles only (unchanged semantics, keep definition fresh)
create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and active = true
      and role in ('admin','manager','agent')
  );
$$;

-- is_manager_or_admin (unchanged, refreshed)
create or replace function public.is_manager_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and active = true
      and role in ('admin','manager')
  );
$$;

-- Let viewers read the board/table/dashboard data (SELECT only; writes still
-- require is_active_staff()).
drop policy if exists leads_select on public.leads;
create policy leads_select on public.leads
  for select to authenticated
  using (public.can_read_leads());

drop policy if exists notes_select on public.notes;
create policy notes_select on public.notes
  for select to authenticated
  using (public.can_read_leads());

drop policy if exists stage_events_select on public.stage_events;
create policy stage_events_select on public.stage_events
  for select to authenticated
  using (public.can_read_leads());

-- ---------------------------------------------------------------------------
-- message_log (WhatsApp / provider messaging; written only by service role / n8n)
-- ---------------------------------------------------------------------------

create table if not exists public.message_log (
  id                  uuid primary key default gen_random_uuid(),
  lead_id             uuid not null references public.leads(id) on delete cascade,
  direction           text not null default 'outbound' check (direction in ('inbound','outbound')),
  provider            text not null default 'whatsapp',
  provider_message_id text unique,
  template_name       text not null default '',
  status              text not null default 'queued'
                      check (status in ('queued','accepted','sent','delivered','read','failed')),
  error_text          text not null default '',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

alter table public.message_log enable row level security;

drop policy if exists message_log_select on public.message_log;
create policy message_log_select on public.message_log
  for select to authenticated
  using (public.can_read_leads());
-- No INSERT/UPDATE/DELETE policies: only service_role / n8n writes.

do $$
begin
  begin
    alter publication supabase_realtime add table public.message_log;
  exception when duplicate_object then null;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- webhook_events (Meta webhook inbox; service role / n8n only)
-- ---------------------------------------------------------------------------

create table if not exists public.webhook_events (
  id           uuid primary key default gen_random_uuid(),
  event_key    text unique,
  source       text not null default 'meta',
  status       text not null default 'received'
               check (status in ('received','processing','processed','skipped','failed')),
  error_text   text not null default '',
  payload      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  processed_at timestamptz
);

alter table public.webhook_events enable row level security;

drop policy if exists webhook_events_select on public.webhook_events;
create policy webhook_events_select on public.webhook_events
  for select to authenticated
  using (public.is_manager_or_admin());
-- No INSERT/UPDATE/DELETE policies: only service_role / n8n writes.
