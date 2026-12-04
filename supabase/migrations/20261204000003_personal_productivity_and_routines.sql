-- DisciplineX Personal Daily Productivity & Monthly Routines Migration
-- Safe, non-destructive additive migration:
-- 1. Replaces placement-only task category check with flexible non-empty categories + task_categories table
-- 2. Adds routines and routine_activities tables with strict RLS
-- 3. Links tasks to routine_activities with idempotent uniqueness and exception tracking
-- 4. Updates handle_new_user() to initialize general personal categories instead of placement data

-- ============================================================================
-- 1. FLEXIBLE TASK CATEGORIES
-- ============================================================================
alter table public.tasks drop constraint if exists tasks_category_check;
alter table public.tasks
  add constraint tasks_category_non_empty check (char_length(trim(category)) > 0);

create table if not exists public.task_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  color_hex text not null default '#6F4E37',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);

create index if not exists idx_task_categories_user on public.task_categories (user_id, name);

drop trigger if exists set_task_categories_updated_at on public.task_categories;
create trigger set_task_categories_updated_at
  before update on public.task_categories
  for each row execute function public.set_updated_at();

alter table public.task_categories enable row level security;

drop policy if exists "Users can manage own task categories" on public.task_categories;
create policy "Users can manage own task categories" on public.task_categories
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- 2. MONTHLY ROUTINES & ROUTINE ACTIVITIES
-- ============================================================================
create table if not exists public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  description text,
  start_date date not null,
  end_date date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_routine_dates check (end_date >= start_date)
);

create index if not exists idx_routines_user on public.routines (user_id, start_date desc);

drop trigger if exists set_routines_updated_at on public.routines;
create trigger set_routines_updated_at
  before update on public.routines
  for each row execute function public.set_updated_at();

alter table public.routines enable row level security;

drop policy if exists "Users can manage own routines" on public.routines;
create policy "Users can manage own routines" on public.routines
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.routine_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  routine_id uuid not null references public.routines(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text,
  category text not null default 'Personal' check (char_length(trim(category)) > 0),
  priority text not null default 'Medium'
    check (priority in ('Low', 'Medium', 'High', 'Critical')),
  start_time time not null,
  end_time time not null,
  crosses_midnight boolean not null default false,
  repeat_pattern text not null default 'daily'
    check (repeat_pattern in ('daily', 'weekdays', 'weekends', 'custom')),
  repeat_days integer[] not null default '{0,1,2,3,4,5,6}'::integer[],
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_activity_time_range check (
    (not crosses_midnight and end_time > start_time) or
    (crosses_midnight and end_time <= start_time)
  )
);

create index if not exists idx_routine_activities_routine
  on public.routine_activities (routine_id, sort_order);

drop trigger if exists set_routine_activities_updated_at on public.routine_activities;
create trigger set_routine_activities_updated_at
  before update on public.routine_activities
  for each row execute function public.set_updated_at();

alter table public.routine_activities enable row level security;

drop policy if exists "Users can manage own routine activities" on public.routine_activities;
create policy "Users can manage own routine activities" on public.routine_activities
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.routines r
      where r.id = routine_id
        and r.user_id = auth.uid()
    )
  );

-- ============================================================================
-- 3. LINK TASKS TO ROUTINES (IDEMPOTENT GENERATION + INDIVIDUAL EXCEPTIONS)
-- ============================================================================
alter table public.tasks
  add column if not exists routine_id uuid references public.routines(id) on delete set null,
  add column if not exists routine_activity_id uuid references public.routine_activities(id) on delete set null,
  add column if not exists is_routine_exception boolean not null default false;

create index if not exists idx_tasks_routine
  on public.tasks (user_id, routine_id, task_date)
  where routine_id is not null;

create unique index if not exists uq_tasks_routine_activity_date
  on public.tasks (user_id, routine_activity_id, task_date)
  where routine_activity_id is not null;

-- Harden tasks RLS policy to also verify routine_id / routine_activity_id ownership when present
drop policy if exists "Users can manage own tasks" on public.tasks;
create policy "Users can manage own tasks" on public.tasks
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      rescheduled_from_id is null
      or exists (
        select 1 from public.tasks parent_task
        where parent_task.id = rescheduled_from_id
          and parent_task.user_id = auth.uid()
      )
    )
    and (
      routine_id is null
      or exists (
        select 1 from public.routines r
        where r.id = routine_id
          and r.user_id = auth.uid()
      )
    )
    and (
      routine_activity_id is null
      or exists (
        select 1 from public.routine_activities ra
        where ra.id = routine_activity_id
          and ra.user_id = auth.uid()
      )
    )
  );

-- ============================================================================
-- 4. UPDATE SIGNUP TRIGGER FOR PERSONAL PRODUCTIVITY CATEGORIES
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.task_categories (user_id, name, color_hex, is_default) values
    (new.id, 'Personal', '#8F7A68', true),
    (new.id, 'Learning', '#8B4A2B', true),
    (new.id, 'Health & Fitness', '#4D724D', true),
    (new.id, 'Work', '#6F4E37', true),
    (new.id, 'Projects', '#4E6458', true),
    (new.id, 'Reading', '#A46B2D', true),
    (new.id, 'Other', '#776B63', true)
  on conflict (user_id, name) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
