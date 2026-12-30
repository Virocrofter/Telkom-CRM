-- Telekoms Wireless CRM — initial schema, triggers, RLS.
-- Run once, top-to-bottom, in the Supabase SQL Editor.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  role        text not null default 'agent' check (role in ('admin','manager','agent','viewer')),
  active      boolean not null default true,
  phone       text not null default '',
  created_at  timestamptz not null default now()
);

create table if not exists public.leads (
  id                uuid primary key default gen_random_uuid(),
  leadgen_id        text unique,
  full_name         text not null default '',
  phone             text not null default '',
  phone_key         text,
  email             text not null default '',
  suburb            text not null default '',
  package           text not null default '',
  source            text not null default 'Meta ad'
                    check (source in ('Meta ad','WhatsApp','Referral','Walk-in','Website','Other')),
  stage             text not null default 'New lead'
                    check (stage in ('New lead','Contacted','Coverage checked','Quote sent','Install booked','Active','Lost')),
  coverage          text not null default 'Unknown'
                    check (coverage in ('Unknown','Covered','Not covered')),
  monthly_value     numeric(12,2),
  install_date      date,
  next_follow_up    date,
  lost_reason_code  text not null default '',
  lost_reason_note  text not null default '',
  assigned_to       uuid references public.profiles(id),
  last_contacted_at timestamptz,
  first_response_at timestamptz,
  activated_at      timestamptz,
  created_by        uuid,
  deleted_at        timestamptz,
  version           integer not null default 1,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists leads_phone_key_idx on public.leads (phone_key);
create index if not exists leads_open_stage_idx on public.leads (stage) where deleted_at is null;

create table if not exists public.notes (
  id         uuid primary key default gen_random_uuid(),
  lead_id    uuid not null references public.leads(id) on delete cascade,
  author_id  uuid references auth.users(id),
  body       text not null check (btrim(body) <> ''),
  created_at timestamptz not null default now()
);

create table if not exists public.stage_events (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references public.leads(id) on delete cascade,
  from_stage  text,
  to_stage    text not null,
  changed_by  uuid,
  actor_label text not null default 'Staff',
  created_at  timestamptz not null default now()
);

create table if not exists public.ad_spend_daily (
  id         uuid primary key default gen_random_uuid(),
  spend_date date not null,
  campaign   text not null default '',
  amount     numeric(12,2) not null default 0 check (amount >= 0),
  created_at timestamptz not null default now(),
  unique (spend_date, campaign)
);

create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb
);

-- ---------------------------------------------------------------------------
-- Trigger functions
-- ---------------------------------------------------------------------------

create or replace function public.leads_before_write()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- normalise phone key: digits only; leading 0 -> 27 when length >= 10
  new.phone_key := nullif(
    case
      when regexp_replace(coalesce(new.phone, ''), '[^0-9]', '', 'g') ~ '^0[0-9]{9,}$'
        then '27' || substr(regexp_replace(new.phone, '[^0-9]', '', 'g'), 2)
      else regexp_replace(coalesce(new.phone, ''), '[^0-9]', '', 'g')
    end,
    '');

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

drop trigger if exists leads_before_write_trg on public.leads;
create trigger leads_before_write_trg
  before insert or update on public.leads
  for each row execute function public.leads_before_write();

create or replace function public.log_stage_event()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.stage <> 'New lead' then
      insert into public.stage_events (lead_id, from_stage, to_stage, changed_by, actor_label)
      values (new.id, null, new.stage, auth.uid(),
              coalesce((select full_name from public.profiles where id = auth.uid()), 'Staff'));
    end if;
  elsif tg_op = 'UPDATE' then
    if old.stage is distinct from new.stage then
      insert into public.stage_events (lead_id, from_stage, to_stage, changed_by, actor_label)
      values (new.id, old.stage, new.stage, auth.uid(),
              case when auth.uid() is null then 'Automation'
                   else coalesce((select full_name from public.profiles where id = auth.uid()), 'Staff')
              end);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists log_stage_event_trg on public.leads;
create trigger log_stage_event_trg
  after insert or update on public.leads
  for each row execute function public.log_stage_event();

-- ---------------------------------------------------------------------------
-- RLS helper functions (security definer, stable, non-recursive)
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.leads          enable row level security;
alter table public.notes          enable row level security;
alter table public.stage_events   enable row level security;
alter table public.ad_spend_daily enable row level security;
alter table public.app_settings   enable row level security;

-- profiles: read own row, read active staff list (for assignment dropdown),
-- manager/admin read all. No client write policies (managed via SQL / service role).
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid() or (active = true and public.is_active_staff()));

drop policy if exists profiles_select_mgr on public.profiles;
create policy profiles_select_mgr on public.profiles
  for select to authenticated
  using (public.is_manager_or_admin());

-- leads
drop policy if exists leads_select on public.leads;
create policy leads_select on public.leads
  for select to authenticated
  using (public.is_active_staff());

drop policy if exists leads_insert on public.leads;
create policy leads_insert on public.leads
  for insert to authenticated
  with check (public.is_active_staff());

drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads
  for update to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

-- (soft delete / restore restricted to manager/admin in the leads_before_write trigger)

-- notes
drop policy if exists notes_select on public.notes;
create policy notes_select on public.notes
  for select to authenticated
  using (public.is_active_staff());

drop policy if exists notes_insert on public.notes;
create policy notes_insert on public.notes
  for insert to authenticated
  with check (public.is_active_staff() and author_id = auth.uid());

drop policy if exists notes_update_own on public.notes;
create policy notes_update_own on public.notes
  for update to authenticated
  using (author_id = auth.uid())
  with check (author_id = auth.uid());

-- stage_events
drop policy if exists stage_events_select on public.stage_events;
create policy stage_events_select on public.stage_events
  for select to authenticated
  using (public.is_active_staff());

drop policy if exists stage_events_insert on public.stage_events;
create policy stage_events_insert on public.stage_events
  for insert to authenticated
  with check (public.is_active_staff());

-- ad_spend_daily: staff read, manager/admin write
drop policy if exists ad_spend_select on public.ad_spend_daily;
create policy ad_spend_select on public.ad_spend_daily
  for select to authenticated
  using (public.is_active_staff());

drop policy if exists ad_spend_write on public.ad_spend_daily;
create policy ad_spend_write on public.ad_spend_daily
  for insert to authenticated
  with check (public.is_manager_or_admin());

drop policy if exists ad_spend_update on public.ad_spend_daily;
create policy ad_spend_update on public.ad_spend_daily
  for update to authenticated
  using (public.is_manager_or_admin())
  with check (public.is_manager_or_admin());

drop policy if exists ad_spend_delete on public.ad_spend_daily;
create policy ad_spend_delete on public.ad_spend_daily
  for delete to authenticated
  using (public.is_manager_or_admin());

-- app_settings
drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select on public.app_settings
  for select to authenticated
  using (public.is_active_staff());

drop policy if exists app_settings_all on public.app_settings;
create policy app_settings_all on public.app_settings
  for all to authenticated
  using (public.is_manager_or_admin())
  with check (public.is_manager_or_admin());

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

do $$
begin
  begin
    alter publication supabase_realtime add table public.leads;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.notes;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.stage_events;
  exception when duplicate_object then null;
  end;
end $$;
