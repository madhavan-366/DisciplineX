-- Fix PostgreSQL 42P17 Infinite Recursion on public.tasks RLS Policies (Hardened Split Policies)
-- Safe, non-destructive, idempotent migration:
-- 1. Ensures RLS remains enabled on public.tasks (never disabled or dropped).
-- 2. Hardens public.user_owns_task(uuid) as a narrowly scoped SECURITY DEFINER helper
--    with explicit search_path and restricted EXECUTE grants (authenticated only).
-- 3. Replaces the legacy FOR ALL policy ("Users can manage own tasks") with explicit,
--    non-recursive SELECT, INSERT, UPDATE, and DELETE policies scoped to authenticated
--    using auth.uid() = user_id (the ownership column in public.tasks).

alter table public.tasks enable row level security;

create or replace function public.user_owns_task(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_task_id is not null
    and auth.uid() is not null
    and exists (
      select 1
      from public.tasks t
      where t.id = p_task_id
        and t.user_id = auth.uid()
    );
$$;

revoke all on function public.user_owns_task(uuid) from public, anon;
grant execute on function public.user_owns_task(uuid) to authenticated;

drop policy if exists "Users can manage own tasks" on public.tasks;
drop policy if exists "Users can view own tasks" on public.tasks;
drop policy if exists "Users can insert own tasks" on public.tasks;
drop policy if exists "Users can update own tasks" on public.tasks;
drop policy if exists "Users can delete own tasks" on public.tasks;

-- SELECT: users can view only their own tasks (no subqueries, zero recursion risk)
create policy "Users can view own tasks" on public.tasks
  for select
  to authenticated
  using (auth.uid() = user_id);

-- INSERT: users can insert tasks only for their own authenticated user_id
-- and may only link rescheduled_from_id / routine_id / routine_activity_id they own
create policy "Users can insert own tasks" on public.tasks
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      rescheduled_from_id is null
      or public.user_owns_task(rescheduled_from_id)
    )
    and (
      routine_id is null
      or exists (
        select 1
        from public.routines r
        where r.id = routine_id
          and r.user_id = auth.uid()
      )
    )
    and (
      routine_activity_id is null
      or exists (
        select 1
        from public.routine_activities ra
        where ra.id = routine_activity_id
          and ra.user_id = auth.uid()
      )
    )
  );

-- UPDATE: users can update only their own tasks and retain ownership + valid parent references
create policy "Users can update own tasks" on public.tasks
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      rescheduled_from_id is null
      or public.user_owns_task(rescheduled_from_id)
    )
    and (
      routine_id is null
      or exists (
        select 1
        from public.routines r
        where r.id = routine_id
          and r.user_id = auth.uid()
      )
    )
    and (
      routine_activity_id is null
      or exists (
        select 1
        from public.routine_activities ra
        where ra.id = routine_activity_id
          and ra.user_id = auth.uid()
      )
    )
  );

-- DELETE: users can delete only their own tasks
create policy "Users can delete own tasks" on public.tasks
  for delete
  to authenticated
  using (auth.uid() = user_id);
