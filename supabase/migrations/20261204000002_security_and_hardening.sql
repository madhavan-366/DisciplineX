-- DAYTRACK Security & Integrity Hardening Migration
-- Non-destructive additive migration: strengthens cross-table RLS ownership checks,
-- hardens function search_path/grants, and prevents concurrent curriculum seeding duplicates.

-- 1. Harden set_updated_at() with explicit search_path
alter function public.set_updated_at() set search_path = public;

-- 2. Restrict direct execution of SECURITY DEFINER trigger function
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 3. Prevent duplicate topic names within the same subject (idempotent curriculum seeding)
create unique index if not exists uq_placement_topics_subject_name
  on public.placement_topics (subject_id, name);

-- 4. Index for reschedule history lookups
create index if not exists idx_tasks_rescheduled_from
  on public.tasks (user_id, rescheduled_from_id)
  where rescheduled_from_id is not null;

-- 5. Harden RLS policies on child tables to enforce parent-row ownership (prevents cross-user FK attachment)

-- tasks: if rescheduled_from_id is provided, it must belong to auth.uid()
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
  );

-- task_completion_records: task_id must belong to auth.uid()
drop policy if exists "Users can manage own completion records" on public.task_completion_records;
create policy "Users can manage own completion records" on public.task_completion_records
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.tasks t
      where t.id = task_id
        and t.user_id = auth.uid()
    )
  );

-- placement_topics: subject_id must belong to auth.uid()
drop policy if exists "Users can manage own placement topics" on public.placement_topics;
create policy "Users can manage own placement topics" on public.placement_topics
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.placement_subjects s
      where s.id = subject_id
        and s.user_id = auth.uid()
    )
  );

-- practice_sessions: topic_id must belong to auth.uid()
drop policy if exists "Users can manage own practice sessions" on public.practice_sessions;
create policy "Users can manage own practice sessions" on public.practice_sessions
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.placement_topics tp
      where tp.id = topic_id
        and tp.user_id = auth.uid()
    )
  );

-- habit_completions: habit_id must belong to auth.uid()
drop policy if exists "Users can manage own habit completions" on public.habit_completions;
create policy "Users can manage own habit completions" on public.habit_completions
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.habits h
      where h.id = habit_id
        and h.user_id = auth.uid()
    )
  );

-- notifications: if task_id is provided, it must belong to auth.uid()
drop policy if exists "Users can manage own notifications" on public.notifications;
create policy "Users can manage own notifications" on public.notifications
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      task_id is null
      or exists (
        select 1 from public.tasks t
        where t.id = task_id
          and t.user_id = auth.uid()
      )
    )
  );
