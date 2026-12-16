-- ============================================================================
-- PitchPilot AI — Complete Non-Destructive Supabase Database Migration
-- Run this entire script once in Supabase Dashboard -> SQL Editor -> Run.
-- Safe & idempotent: preserves all existing users, profiles, and projects.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. User Profiles Table (linked 1:1 to auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'Founder',
  email text not null default '',
  role text not null default 'Startup Founder',
  company text not null default '',
  bio text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists name text not null default 'Founder';
alter table public.profiles add column if not exists email text not null default '';
alter table public.profiles add column if not exists role text not null default 'Startup Founder';
alter table public.profiles add column if not exists company text not null default '';
alter table public.profiles add column if not exists bio text not null default '';
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

-- Backfill profile rows for any existing authenticated users
insert into public.profiles (id, name, email, role, company, bio, created_at, updated_at)
select
  u.id,
  coalesce(nullif(u.raw_user_meta_data->>'name', ''), split_part(coalesce(u.email, ''), '@', 1), 'Founder'),
  coalesce(u.email, ''),
  coalesce(nullif(u.raw_user_meta_data->>'role', ''), 'Startup Founder'),
  coalesce(u.raw_user_meta_data->>'company', ''),
  coalesce(u.raw_user_meta_data->>'bio', ''),
  coalesce(u.created_at, now()),
  now()
from auth.users u
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 2. Startup Projects Table (core projects + ML analysis + financials + deck + interviews)
-- ----------------------------------------------------------------------------
create table if not exists public.startup_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  startup_name text not null default 'Untitled Startup',
  description text not null default '',
  category text not null default 'B2B SaaS & AI',
  predicted_category text not null default 'B2B SaaS & AI',
  readiness_score numeric not null default 0,
  feasibility_score numeric not null default 0,
  market_potential_score numeric not null default 0,
  financial_viability_score numeric not null default 0,
  status text not null default 'Active',
  analysis_report jsonb not null default '{}'::jsonb,
  financial_report jsonb not null default '{}'::jsonb,
  pitch_deck jsonb not null default '[]'::jsonb,
  interview_history jsonb not null default '[]'::jsonb,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.startup_projects add column if not exists user_id uuid;
alter table public.startup_projects add column if not exists startup_name text not null default 'Untitled Startup';
alter table public.startup_projects add column if not exists description text not null default '';
alter table public.startup_projects add column if not exists category text not null default 'B2B SaaS & AI';
alter table public.startup_projects add column if not exists predicted_category text not null default 'B2B SaaS & AI';
alter table public.startup_projects add column if not exists readiness_score numeric not null default 0;
alter table public.startup_projects add column if not exists feasibility_score numeric not null default 0;
alter table public.startup_projects add column if not exists market_potential_score numeric not null default 0;
alter table public.startup_projects add column if not exists financial_viability_score numeric not null default 0;
alter table public.startup_projects add column if not exists status text not null default 'Active';
alter table public.startup_projects add column if not exists analysis_report jsonb not null default '{}'::jsonb;
alter table public.startup_projects add column if not exists financial_report jsonb not null default '{}'::jsonb;
alter table public.startup_projects add column if not exists pitch_deck jsonb not null default '[]'::jsonb;
alter table public.startup_projects add column if not exists interview_history jsonb not null default '[]'::jsonb;
alter table public.startup_projects add column if not exists payload jsonb not null default '{}'::jsonb;
alter table public.startup_projects add column if not exists created_at timestamptz not null default now();
alter table public.startup_projects add column if not exists updated_at timestamptz not null default now();

-- Ensure safe defaults and FK constraints on pre-existing startup_projects tables
do $$
declare
  id_type text;
begin
  select data_type into id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'startup_projects' and column_name = 'id';

  if id_type = 'uuid' then
    execute 'alter table public.startup_projects alter column id set default gen_random_uuid()';
  end if;

  execute 'alter table public.startup_projects alter column startup_name set default ''Untitled Startup''';
  execute 'alter table public.startup_projects alter column description set default ''''';
  execute 'alter table public.startup_projects alter column category set default ''B2B SaaS & AI''';
  execute 'alter table public.startup_projects alter column predicted_category set default ''B2B SaaS & AI''';
  execute 'alter table public.startup_projects alter column readiness_score set default 0';
  execute 'alter table public.startup_projects alter column status set default ''Active''';
  execute 'alter table public.startup_projects alter column payload set default ''{}''::jsonb';
  execute 'alter table public.startup_projects alter column created_at set default now()';
  execute 'alter table public.startup_projects alter column updated_at set default now()';

  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'startup_projects'
      and c.contype = 'f'
  ) then
    begin
      alter table public.startup_projects
        add constraint startup_projects_user_id_fkey
        foreign key (user_id) references auth.users(id) on delete cascade;
    exception when foreign_key_violation then
      raise notice 'Skipped adding foreign key on startup_projects.user_id due to existing orphan rows';
    end;
  end if;
end $$;

-- Non-destructively normalize/backfill existing project rows
update public.startup_projects
set
  startup_name = coalesce(nullif(startup_name, ''), nullif(payload->'input'->>'startupName', ''), 'Untitled Startup'),
  description = coalesce(nullif(description, ''), payload->'input'->>'description', ''),
  predicted_category = coalesce(nullif(predicted_category, ''), nullif(payload->'analysis'->>'predictedCategory', ''), nullif(category, ''), 'B2B SaaS & AI'),
  category = coalesce(nullif(category, ''), nullif(predicted_category, ''), nullif(payload->'input'->>'industry', ''), 'B2B SaaS & AI'),
  readiness_score = coalesce(
    readiness_score,
    case
      when (payload->'analysis'->>'investorReadinessScore') ~ '^-?[0-9]+(\.[0-9]+)?$'
        then (payload->'analysis'->>'investorReadinessScore')::numeric
      else 0
    end
  ),
  feasibility_score = coalesce(
    nullif(feasibility_score, 0),
    case
      when (payload->'analysis'->>'feasibilityScore') ~ '^-?[0-9]+(\.[0-9]+)?$'
        then (payload->'analysis'->>'feasibilityScore')::numeric
      else 0
    end
  ),
  market_potential_score = coalesce(
    nullif(market_potential_score, 0),
    case
      when (payload->'analysis'->>'marketPotentialScore') ~ '^-?[0-9]+(\.[0-9]+)?$'
        then (payload->'analysis'->>'marketPotentialScore')::numeric
      else 0
    end
  ),
  financial_viability_score = coalesce(
    nullif(financial_viability_score, 0),
    case
      when (payload->'analysis'->>'financialViabilityScore') ~ '^-?[0-9]+(\.[0-9]+)?$'
        then (payload->'analysis'->>'financialViabilityScore')::numeric
      else 0
    end
  ),
  status = coalesce(nullif(status, ''), nullif(payload->>'status', ''), 'Active'),
  payload = coalesce(payload, '{}'::jsonb),
  analysis_report = case
    when analysis_report is null or analysis_report = '{}'::jsonb
      then coalesce(payload->'analysis', '{}'::jsonb)
    else analysis_report
  end,
  financial_report = case
    when financial_report is null or financial_report = '{}'::jsonb
      then jsonb_build_object(
        'params', coalesce(payload->'financialParams', '{}'::jsonb),
        'summary', coalesce(payload->'financialSummary', '{}'::jsonb)
      )
    else financial_report
  end,
  pitch_deck = case
    when pitch_deck is null or pitch_deck = '[]'::jsonb
      then coalesce(payload->'pitchDeck', '[]'::jsonb)
    else pitch_deck
  end,
  interview_history = case
    when interview_history is null or interview_history = '[]'::jsonb
      then coalesce(payload->'interviewHistory', '[]'::jsonb)
    else interview_history
  end,
  created_at = coalesce(created_at, now()),
  updated_at = coalesce(updated_at, created_at, now());

create index if not exists idx_startup_projects_user_updated
  on public.startup_projects (user_id, updated_at desc);

create index if not exists idx_startup_projects_user_category
  on public.startup_projects (user_id, predicted_category);

-- ----------------------------------------------------------------------------
-- 3. Activity Logs Table (tracks analyses, financial edits, interviews, decks)
-- ----------------------------------------------------------------------------
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid,
  type text not null default 'analysis',
  project_name text not null default '',
  description text not null default '',
  created_at timestamptz not null default now()
);

alter table public.activity_logs add column if not exists user_id uuid;
alter table public.activity_logs add column if not exists project_id uuid;
alter table public.activity_logs add column if not exists type text not null default 'analysis';
alter table public.activity_logs add column if not exists project_name text not null default '';
alter table public.activity_logs add column if not exists description text not null default '';
alter table public.activity_logs add column if not exists created_at timestamptz not null default now();

do $$
declare
  act_id_type text;
begin
  select data_type into act_id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'activity_logs' and column_name = 'id';

  if act_id_type = 'uuid' then
    execute 'alter table public.activity_logs alter column id set default gen_random_uuid()';
  end if;
end $$;

create index if not exists idx_activity_logs_user_created
  on public.activity_logs (user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 4. Automatic updated_at Trigger & New-User Profile Sync Trigger
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at_timestamp()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at_timestamp();

drop trigger if exists trg_startup_projects_updated_at on public.startup_projects;
create trigger trg_startup_projects_updated_at
  before update on public.startup_projects
  for each row execute function public.set_updated_at_timestamp();

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email, role, company, bio)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'name', ''), split_part(coalesce(new.email, ''), '@', 1), 'Founder'),
    coalesce(new.email, ''),
    coalesce(nullif(new.raw_user_meta_data->>'role', ''), 'Startup Founder'),
    coalesce(new.raw_user_meta_data->>'company', ''),
    coalesce(new.raw_user_meta_data->>'bio', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

do $$
begin
  drop trigger if exists on_auth_user_created on auth.users;
  create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_auth_user();
exception when insufficient_privilege then
  raise notice 'Skipping auth.users trigger (profiles are still synced automatically by the backend).';
end $$;

-- ----------------------------------------------------------------------------
-- 5. Strict Row Level Security (RLS) Policies (User-Isolated Access Only)
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.startup_projects enable row level security;
alter table public.activity_logs enable row level security;

-- Remove any legacy/conflicting policies on these tables before recreating clean rules
do $$
declare
  pol record;
begin
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles', 'startup_projects', 'activity_logs')
  loop
    execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end $$;

-- Profiles RLS
create policy "Users can view own profile"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Startup Projects RLS
create policy "Users can view own projects"
  on public.startup_projects for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can insert own projects"
  on public.startup_projects for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own projects"
  on public.startup_projects for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own projects"
  on public.startup_projects for delete
  to authenticated
  using (auth.uid() = user_id);

-- Activity Logs RLS
create policy "Users can view own activity logs"
  on public.activity_logs for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can insert own activity logs"
  on public.activity_logs for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can delete own activity logs"
  on public.activity_logs for delete
  to authenticated
  using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 6. Grants & PostgREST Schema Cache Refresh
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.startup_projects to authenticated;
grant select, insert, update, delete on public.activity_logs to authenticated;

notify pgrst, 'reload schema';
