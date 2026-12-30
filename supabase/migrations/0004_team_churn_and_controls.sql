-- Telekoms Wireless CRM — Batch 4 (additive, idempotent).
-- Run AFTER 0003_ingest_pipeline.sql, in the Supabase SQL Editor.

-- ---------------------------------------------------------------------------
-- is_admin() helper (non-recursive, security definer)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and active = true and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------
-- profiles SELECT: active staff (incl. viewers) can read ACTIVE profiles
-- (assignment labels / team view); own row always readable (even deactivated
-- so the profile-error screen stays understandable). No client writes.
-- ---------------------------------------------------------------------------
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid());

drop policy if exists profiles_select_mgr on public.profiles;
drop policy if exists profiles_select_active on public.profiles;
create policy profiles_select_active on public.profiles
  for select to authenticated
  using (active = true and public.can_read_leads());

drop policy if exists profiles_select_admin on public.profiles;
create policy profiles_select_admin on public.profiles
  for select to authenticated
  using (public.is_manager_or_admin());

-- ---------------------------------------------------------------------------
-- Churned lifecycle stage
-- ---------------------------------------------------------------------------
alter table public.leads add column if not exists churned_at timestamptz;
alter table public.leads add column if not exists churn_reason text not null default '';

alter table public.leads drop constraint if exists leads_stage_check;
alter table public.leads add constraint leads_stage_check
  check (stage in ('New lead','Contacted','Coverage checked','Quote sent','Install booked','Active','Lost','Churned'));

-- Trigger: same lost-reason rule (Lost only), churn timestamps handled.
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
    -- churn bookkeeping
    if new.stage = 'Churned' and new.churned_at is null then
      new.churned_at := now();
    end if;
    if new.stage is distinct from 'Churned' and old.stage = 'Churned' then
      new.churned_at := null;
      new.churn_reason := '';
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Demo mode: admin-only RPC + default row
-- ---------------------------------------------------------------------------
insert into public.app_settings (key, value)
values ('demo_mode', '{"enabled": true}'::jsonb)
on conflict (key) do nothing;

create or replace function public.set_demo_mode(p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can change demo mode.' using errcode = '42501';
  end if;
  insert into public.app_settings (key, value)
  values ('demo_mode', jsonb_build_object('enabled', p_enabled))
  on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('enabled', p_enabled);
end;
$$;

revoke all on function public.set_demo_mode(boolean) from public, anon;
grant execute on function public.set_demo_mode(boolean) to authenticated;

-- NOTE: app_settings keeps SELECT for is_active_staff() (from 0001) so staff
-- can read demo mode. RLS remains enabled everywhere; message_log and
-- webhook_events still have no client write policies.
