import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  'supabase/migrations/20261205000003_tasks_rls_split_and_hardening.sql'
);

describe('tasks RLS recursion fix migration invariants', () => {
  const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

  it('keeps RLS enabled and does not disable or drop RLS or delete user data', () => {
    expect(sql).toMatch(/alter table public\.tasks enable row level security;/i);
    expect(sql).not.toMatch(/disable row level security/i);
    expect(sql).not.toMatch(/\bdrop table\b|\btruncate\b|\bdelete from\b/i);
  });

  it('defines narrowly scoped SECURITY DEFINER helper without unrestricted grants', () => {
    expect(sql).toMatch(/create or replace function public\.user_owns_task\(p_task_id uuid\)/i);
    expect(sql).toMatch(/security definer/i);
    expect(sql).toMatch(/set search_path = public, pg_temp/i);
    expect(sql).toMatch(/revoke all on function public\.user_owns_task\(uuid\) from public, anon;/i);
    expect(sql).toMatch(/grant execute on function public\.user_owns_task\(uuid\) to authenticated;/i);
  });

  it('defines separate non-recursive SELECT, INSERT, UPDATE, DELETE policies on public.tasks', () => {
    expect(sql).toMatch(/create policy "Users can view own tasks" on public\.tasks\s+for select/i);
    expect(sql).toMatch(/create policy "Users can insert own tasks" on public\.tasks\s+for insert/i);
    expect(sql).toMatch(/create policy "Users can update own tasks" on public\.tasks\s+for update/i);
    expect(sql).toMatch(/create policy "Users can delete own tasks" on public\.tasks\s+for delete/i);

    // None of the policies on public.tasks should directly query public.tasks
    const policySection = sql.slice(sql.indexOf('drop policy if exists'));
    expect(policySection).not.toMatch(/\bfrom\s+public\.tasks\b/i);
    expect(policySection).not.toMatch(/\bfrom\s+tasks\b/i);
  });
});
