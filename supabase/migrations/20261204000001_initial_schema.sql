-- DAYTRACK Initial Database Schema
-- Normalized PostgreSQL schema for Supabase with strict Row Level Security (RLS)

-- Extensions
create extension if not exists "pgcrypto";

-- Shared updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 1. PROFILES
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  college_name text,
  target_placement_date date,
  college_completion_date date,
  daily_wake_time time not null default '06:30',
  daily_sleep_time time not null default '23:00',
  preferred_daily_study_hours numeric(4,2) not null default 6.0
    check (preferred_daily_study_hours >= 0 and preferred_daily_study_hours <= 24),
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 2. USER SETTINGS
-- ============================================================================
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'system'
    check (theme in ('light', 'dark', 'system')),
  time_format text not null default '12h'
    check (time_format in ('12h', '24h')),
  timezone text not null default 'Asia/Kolkata',
  default_reminder_minutes integer not null default 10
    check (default_reminder_minutes in (0, 5, 10, 15, 30)),
  browser_notifications_enabled boolean not null default false,
  daily_planning_reminder_time time default '08:00',
  evening_review_reminder_time time default '21:00',
  daily_working_hours numeric(4,2) not null default 8.0
    check (daily_working_hours >= 0 and daily_working_hours <= 24),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. TASKS
-- ============================================================================
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text,
  task_date date not null,
  start_time time not null,
  end_time time not null,
  crosses_midnight boolean not null default false,
  category text not null check (
    category in (
      'DSA',
      'Python',
      'SQL',
      'Core CS',
      'Aptitude',
      'Interview Preparation',
      'College Work',
      'Project Development',
      'Personal',
      'Exercise',
      'Other'
    )
  ),
  priority text not null default 'Medium'
    check (priority in ('Low', 'Medium', 'High', 'Critical')),
  status text not null default 'Not Started'
    check (status in ('Not Started', 'In Progress', 'Completed', 'Missed')),
  reminder_minutes integer
    check (reminder_minutes is null or reminder_minutes in (0, 5, 10, 15, 30)),
  recurrence_rule text not null default 'none'
    check (recurrence_rule in ('none', 'daily', 'weekdays', 'weekends', 'weekly')),
  recurrence_group_id uuid,
  completion_notes text,
  missed_reason text,
  rescheduled_from_id uuid references public.tasks(id) on delete set null,
  rescheduled_to_date date,
  is_rescheduled boolean not null default false,
  timer_started_at timestamptz,
  accumulated_seconds integer not null default 0 check (accumulated_seconds >= 0),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_time_range check (
    (not crosses_midnight and end_time > start_time) or
    (crosses_midnight and end_time <= start_time)
  )
);

create index if not exists idx_tasks_user_date on public.tasks (user_id, task_date, start_time);
create index if not exists idx_tasks_user_status on public.tasks (user_id, status);
create index if not exists idx_tasks_recurrence_group on public.tasks (user_id, recurrence_group_id)
  where recurrence_group_id is not null;

-- Prevent duplicate recurring occurrences for the same recurrence group on the same date
create unique index if not exists uq_tasks_recurrence_date
  on public.tasks (user_id, recurrence_group_id, task_date)
  where recurrence_group_id is not null;

create trigger set_tasks_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 4. TASK COMPLETION RECORDS
-- ============================================================================
create table if not exists public.task_completion_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  record_date date not null,
  status text not null check (status in ('Completed', 'Missed', 'Rescheduled')),
  actual_seconds integer not null default 0 check (actual_seconds >= 0),
  planned_seconds integer not null default 0 check (planned_seconds >= 0),
  notes text,
  missed_reason text,
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_task_completion_records_user_date
  on public.task_completion_records (user_id, record_date);
create index if not exists idx_task_completion_records_task
  on public.task_completion_records (task_id);

create trigger set_task_completion_records_updated_at
  before update on public.task_completion_records
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 5. DAILY GOALS (Daily Planner MITs & Category Allocations)
-- ============================================================================
create table if not exists public.daily_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_date date not null,
  mit_1 text,
  mit_1_done boolean not null default false,
  mit_2 text,
  mit_2_done boolean not null default false,
  mit_3 text,
  mit_3_done boolean not null default false,
  morning_confirmed boolean not null default false,
  evening_reviewed boolean not null default false,
  category_allocations jsonb not null default '{}'::jsonb,
  daily_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, goal_date)
);

create index if not exists idx_daily_goals_user_date on public.daily_goals (user_id, goal_date);

create trigger set_daily_goals_updated_at
  before update on public.daily_goals
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 6. DAILY REFLECTIONS (End-of-Day Report)
-- ============================================================================
create table if not exists public.daily_reflections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reflection_date date not null,
  accomplished text not null default '',
  failed_to_complete text not null default '',
  time_wasted_reason text not null default '',
  improve_tomorrow text not null default '',
  productivity_rating integer check (productivity_rating is null or productivity_rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, reflection_date)
);

create index if not exists idx_daily_reflections_user_date
  on public.daily_reflections (user_id, reflection_date);

create trigger set_daily_reflections_updated_at
  before update on public.daily_reflections
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 7. PLACEMENT SUBJECTS
-- ============================================================================
create table if not exists public.placement_subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  category_group text not null default 'DSA and Coding',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);

create index if not exists idx_placement_subjects_user
  on public.placement_subjects (user_id, sort_order);

create trigger set_placement_subjects_updated_at
  before update on public.placement_subjects
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 8. PLACEMENT TOPICS
-- ============================================================================
create table if not exists public.placement_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references public.placement_subjects(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  status text not null default 'Not Started'
    check (status in ('Not Started', 'Learning', 'Practicing', 'Completed')),
  questions_solved integer not null default 0 check (questions_solved >= 0),
  target_questions integer not null default 10 check (target_questions >= 0),
  target_completion_date date,
  mistakes_notes text,
  revision_notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_placement_topics_user_subject
  on public.placement_topics (user_id, subject_id, sort_order);

create trigger set_placement_topics_updated_at
  before update on public.placement_topics
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 9. PRACTICE SESSIONS
-- ============================================================================
create table if not exists public.practice_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id uuid not null references public.placement_topics(id) on delete cascade,
  session_date date not null default current_date,
  duration_minutes integer not null check (duration_minutes > 0),
  questions_attempted integer not null default 0 check (questions_attempted >= 0),
  questions_solved integer not null default 0 check (questions_solved >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_practice_sessions_user_date
  on public.practice_sessions (user_id, session_date);
create index if not exists idx_practice_sessions_topic
  on public.practice_sessions (topic_id);

create trigger set_practice_sessions_updated_at
  before update on public.practice_sessions
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 10. HABITS
-- ============================================================================
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  description text,
  scheduled_days integer[] not null default '{0,1,2,3,4,5,6}'::integer[],
  target_per_week integer not null default 7 check (target_per_week between 1 and 7),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_habits_user on public.habits (user_id, is_archived);

create trigger set_habits_updated_at
  before update on public.habits
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 11. HABIT COMPLETIONS
-- ============================================================================
create table if not exists public.habit_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  completed_date date not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (habit_id, completed_date)
);

create index if not exists idx_habit_completions_user_date
  on public.habit_completions (user_id, completed_date);

create trigger set_habit_completions_updated_at
  before update on public.habit_completions
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 12. NOTIFICATIONS
-- ============================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete cascade,
  title text not null,
  message text not null,
  type text not null check (type in ('upcoming', 'overdue', 'planning', 'evening_review', 'system')),
  dedup_key text,
  is_read boolean not null default false,
  scheduled_for timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, dedup_key)
);

create index if not exists idx_notifications_user_read
  on public.notifications (user_id, is_read, created_at desc);

create trigger set_notifications_updated_at
  before update on public.notifications
  for each row execute function public.set_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- Every user-owned table restricts all operations to auth.uid() = owner
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.tasks enable row level security;
alter table public.task_completion_records enable row level security;
alter table public.daily_goals enable row level security;
alter table public.daily_reflections enable row level security;
alter table public.placement_subjects enable row level security;
alter table public.placement_topics enable row level security;
alter table public.practice_sessions enable row level security;
alter table public.habits enable row level security;
alter table public.habit_completions enable row level security;
alter table public.notifications enable row level security;

-- profiles (uses id = auth.uid())
create policy "Users can view own profile" on public.profiles
  for select using (auth.uid() = id);
create policy "Users can insert own profile" on public.profiles
  for insert with check (auth.uid() = id);
create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users can delete own profile" on public.profiles
  for delete using (auth.uid() = id);

-- user_settings
create policy "Users can manage own settings" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- tasks
create policy "Users can manage own tasks" on public.tasks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- task_completion_records
create policy "Users can manage own completion records" on public.task_completion_records
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- daily_goals
create policy "Users can manage own daily goals" on public.daily_goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- daily_reflections
create policy "Users can manage own daily reflections" on public.daily_reflections
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- placement_subjects
create policy "Users can manage own placement subjects" on public.placement_subjects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- placement_topics
create policy "Users can manage own placement topics" on public.placement_topics
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- practice_sessions
create policy "Users can manage own practice sessions" on public.practice_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- habits
create policy "Users can manage own habits" on public.habits
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- habit_completions
create policy "Users can manage own habit completions" on public.habit_completions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- notifications
create policy "Users can manage own notifications" on public.notifications
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- AUTOMATIC USER BOOTSTRAP TRIGGER
-- Creates profile, user_settings, and default placement curriculum on signup
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  dsa_id uuid;
  prog_id uuid;
  core_id uuid;
  other_id uuid;
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  -- Seed default placement subjects if user has none
  if not exists (select 1 from public.placement_subjects where user_id = new.id) then
    insert into public.placement_subjects (user_id, name, category_group, sort_order)
    values (new.id, 'DSA and Coding', 'DSA and Coding', 1)
    returning id into dsa_id;

    insert into public.placement_topics (user_id, subject_id, name, target_questions, sort_order) values
      (new.id, dsa_id, 'Arrays', 25, 1),
      (new.id, dsa_id, 'Strings', 20, 2),
      (new.id, dsa_id, 'HashMaps', 20, 3),
      (new.id, dsa_id, 'Searching and Sorting', 20, 4),
      (new.id, dsa_id, 'Two Pointers', 15, 5),
      (new.id, dsa_id, 'Sliding Window', 15, 6),
      (new.id, dsa_id, 'Recursion', 15, 7),
      (new.id, dsa_id, 'Linked Lists', 15, 8),
      (new.id, dsa_id, 'Stacks and Queues', 15, 9),
      (new.id, dsa_id, 'Trees', 25, 10),
      (new.id, dsa_id, 'Graphs', 25, 11),
      (new.id, dsa_id, 'Dynamic Programming', 30, 12);

    insert into public.placement_subjects (user_id, name, category_group, sort_order)
    values (new.id, 'Programming', 'Programming', 2)
    returning id into prog_id;

    insert into public.placement_topics (user_id, subject_id, name, target_questions, sort_order) values
      (new.id, prog_id, 'Python', 20, 1),
      (new.id, prog_id, 'SQL', 25, 2),
      (new.id, prog_id, 'JavaScript', 15, 3);

    insert into public.placement_subjects (user_id, name, category_group, sort_order)
    values (new.id, 'Core Computer Science', 'Core Computer Science', 3)
    returning id into core_id;

    insert into public.placement_topics (user_id, subject_id, name, target_questions, sort_order) values
      (new.id, core_id, 'DBMS', 20, 1),
      (new.id, core_id, 'Operating Systems', 20, 2),
      (new.id, core_id, 'Computer Networks', 15, 3),
      (new.id, core_id, 'Object-Oriented Programming', 20, 4);

    insert into public.placement_subjects (user_id, name, category_group, sort_order)
    values (new.id, 'Other Preparation', 'Other Preparation', 4)
    returning id into other_id;

    insert into public.placement_topics (user_id, subject_id, name, target_questions, sort_order) values
      (new.id, other_id, 'Aptitude', 30, 1),
      (new.id, other_id, 'Logical Reasoning', 25, 2),
      (new.id, other_id, 'Verbal Ability', 20, 3),
      (new.id, other_id, 'Technical Interview', 15, 4),
      (new.id, other_id, 'HR Interview', 10, 5),
      (new.id, other_id, 'Mock Interviews', 10, 6);
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
