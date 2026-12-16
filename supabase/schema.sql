-- PitchPilot AI - Canonical Supabase PostgreSQL Schema with Row Level Security (RLS)
-- Identical to /supabase_migration.sql: safe & idempotent to run in Supabase SQL Editor.

create extension if not exists pgcrypto;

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

create index if not exists idx_startup_projects_user_updated
  on public.startup_projects (user_id, updated_at desc);

create index if not exists idx_startup_projects_user_category
  on public.startup_projects (user_id, predicted_category);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid,
  type text not null default 'analysis',
  project_name text not null default '',
  description text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_logs_user_created
  on public.activity_logs (user_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.startup_projects enable row level security;
alter table public.activity_logs enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select to authenticated
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Users can view own projects" on public.startup_projects;
create policy "Users can view own projects"
  on public.startup_projects for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own projects" on public.startup_projects;
create policy "Users can insert own projects"
  on public.startup_projects for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own projects" on public.startup_projects;
create policy "Users can update own projects"
  on public.startup_projects for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own projects" on public.startup_projects;
create policy "Users can delete own projects"
  on public.startup_projects for delete to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can view own activity logs" on public.activity_logs;
create policy "Users can view own activity logs"
  on public.activity_logs for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own activity logs" on public.activity_logs;
create policy "Users can insert own activity logs"
  on public.activity_logs for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own activity logs" on public.activity_logs;
create policy "Users can delete own activity logs"
  on public.activity_logs for delete to authenticated
  using (auth.uid() = user_id);
