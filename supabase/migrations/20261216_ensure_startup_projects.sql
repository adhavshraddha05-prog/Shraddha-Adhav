-- Non-destructive migration to ensure PitchPilot AI tables, columns, indexes, and RLS policies exist.
-- Safe to run multiple times in Supabase Dashboard -> SQL Editor without dropping existing data.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null,
  role text not null default 'Startup Founder',
  company text not null default '',
  bio text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.startup_projects (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  startup_name text not null,
  predicted_category text not null,
  status text not null default 'Active',
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.startup_projects add column if not exists startup_name text not null default 'Untitled Startup';
alter table public.startup_projects add column if not exists predicted_category text not null default 'B2B SaaS & AI';
alter table public.startup_projects add column if not exists status text not null default 'Active';
alter table public.startup_projects add column if not exists payload jsonb not null default '{}'::jsonb;
alter table public.startup_projects add column if not exists created_at timestamptz not null default now();
alter table public.startup_projects add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_startup_projects_user_updated
  on public.startup_projects (user_id, updated_at desc);

create table if not exists public.activity_logs (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  project_name text not null,
  description text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_logs_user_created
  on public.activity_logs (user_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.startup_projects enable row level security;
alter table public.activity_logs enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Users can view own projects" on public.startup_projects;
create policy "Users can view own projects"
  on public.startup_projects for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own projects" on public.startup_projects;
create policy "Users can insert own projects"
  on public.startup_projects for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own projects" on public.startup_projects;
create policy "Users can update own projects"
  on public.startup_projects for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own projects" on public.startup_projects;
create policy "Users can delete own projects"
  on public.startup_projects for delete
  using (auth.uid() = user_id);

drop policy if exists "Users can view own activity logs" on public.activity_logs;
create policy "Users can view own activity logs"
  on public.activity_logs for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own activity logs" on public.activity_logs;
create policy "Users can insert own activity logs"
  on public.activity_logs for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own activity logs" on public.activity_logs;
create policy "Users can delete own activity logs"
  on public.activity_logs for delete
  using (auth.uid() = user_id);
