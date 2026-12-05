-- DisciplineX Hierarchical Main Activities, Sub-Activities, and Weekday-Specific Routines
-- Safe, non-destructive additive migration:
-- 1. Adds skipped_dates to routines for excluding selected dates during generation
-- 2. Adds weekday (0=Sun..6=Sat) and notes to routine_activities for per-weekday schedules
-- 3. Creates routine_sub_activities for template sub-activities inside weekday main activities
-- 4. Creates task_sub_activities for daily sub-activity instances with independent completion & timestamps
-- 5. Enforces strict foreign keys, unique idempotency indexes, and user-isolated RLS policies

-- ============================================================================
-- 1. EXTEND ROUTINES & ROUTINE ACTIVITIES FOR WEEKDAY-SPECIFIC SCHEDULES
-- ============================================================================
alter table public.routines
  add column if not exists skipped_dates date[] not null default '{}'::date[];

alter table public.routine_activities
  add column if not exists weekday integer check (weekday is null or (weekday between 0 and 6)),
  add column if not exists notes text;

create index if not exists idx_routine_activities_routine_weekday
  on public.routine_activities (routine_id, weekday, sort_order);

-- ============================================================================
-- 2. ROUTINE SUB-ACTIVITIES (TEMPLATE LEVEL)
-- ============================================================================
create table if not exists public.routine_sub_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  routine_activity_id uuid not null references public.routine_activities(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  duration_minutes integer check (duration_minutes is null or duration_minutes > 0),
  notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_routine_sub_activities_activity
  on public.routine_sub_activities (routine_activity_id, sort_order);

create index if not exists idx_routine_sub_activities_user
  on public.routine_sub_activities (user_id);

drop trigger if exists set_routine_sub_activities_updated_at on public.routine_sub_activities;
create trigger set_routine_sub_activities_updated_at
  before update on public.routine_sub_activities
  for each row execute function public.set_updated_at();

alter table public.routine_sub_activities enable row level security;

drop policy if exists "Users can manage own routine sub-activities" on public.routine_sub_activities;
create policy "Users can manage own routine sub-activities" on public.routine_sub_activities
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.routine_activities ra
      where ra.id = routine_activity_id
        and ra.user_id = auth.uid()
    )
  );

-- ============================================================================
-- 3. TASK SUB-ACTIVITIES (GENERATED DAILY INSTANCES + STANDALONE TASKS)
-- ============================================================================
create table if not exists public.task_sub_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  routine_sub_activity_id uuid references public.routine_sub_activities(id) on delete set null,
  title text not null check (char_length(trim(title)) > 0),
  duration_minutes integer check (duration_minutes is null or duration_minutes > 0),
  notes text,
  is_completed boolean not null default false,
  completed_at timestamptz,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_task_sub_activities_task
  on public.task_sub_activities (task_id, sort_order);

create index if not exists idx_task_sub_activities_user_task
  on public.task_sub_activities (user_id, task_id);

-- Prevent duplicate sub-activity generation for the same daily main task and template sub-activity
create unique index if not exists uq_task_sub_activities_task_template
  on public.task_sub_activities (task_id, routine_sub_activity_id)
  where routine_sub_activity_id is not null;

drop trigger if exists set_task_sub_activities_updated_at on public.task_sub_activities;
create trigger set_task_sub_activities_updated_at
  before update on public.task_sub_activities
  for each row execute function public.set_updated_at();

alter table public.task_sub_activities enable row level security;

drop policy if exists "Users can manage own task sub-activities" on public.task_sub_activities;
create policy "Users can manage own task sub-activities" on public.task_sub_activities
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.tasks t
      where t.id = task_id
        and t.user_id = auth.uid()
    )
    and (
      routine_sub_activity_id is null
      or exists (
        select 1 from public.routine_sub_activities rsa
        where rsa.id = routine_sub_activity_id
          and rsa.user_id = auth.uid()
      )
    )
  );
