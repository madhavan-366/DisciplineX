-- Fix PostgreSQL 42P17 Infinite Recursion on public.tasks RLS Policy
-- Safe, non-destructive additive migration:
-- Replaces the self-referencing subquery on public.tasks inside "Users can manage own tasks"
-- with a SECURITY DEFINER ownership helper function so INSERT/UPDATE on tasks never recurses.

create or replace function public.user_owns_task(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tasks t
    where t.id = p_task_id
      and t.user_id = auth.uid()
  );
$$;

revoke all on function public.user_owns_task(uuid) from public, anon;
grant execute on function public.user_owns_task(uuid) to authenticated;

drop policy if exists "Users can manage own tasks" on public.tasks;
create policy "Users can manage own tasks" on public.tasks
  for all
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
