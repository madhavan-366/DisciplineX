import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { computeDailyProductivity } from '@/lib/analytics';
import { computeSubActivityProgress } from '@/lib/scheduling';
import {
  createRoutineAndGenerateTasks,
  generateRoutineTasksForRange,
  updateRoutineAndApplyFutureTasks,
} from '@/lib/supabase/routines';
import {
  addTaskSubActivity,
  deleteTaskSubActivity,
  fetchSubActivitiesForTasks,
  reorderTaskSubActivities,
  toggleTaskSubActivityCompletion,
  updateTaskSubActivity,
} from '@/lib/supabase/sub-activities';
import {
  toggleManualTaskCompletion,
  updateExistingTask,
} from '@/lib/supabase/tasks';
import type {
  Routine,
  RoutineActivity,
  RoutineSubActivity,
  Task,
  TaskSubActivity,
} from '@/types/database';

type Row = Record<string, unknown> & { id?: string };

/**
 * Stateful in-memory Supabase simulator enforcing:
 * - Row-level user_id isolation (simulating auth.uid() = user_id RLS)
 * - Unique constraints:
 *   - tasks(user_id, routine_activity_id, task_date) where routine_activity_id is not null
 *   - task_sub_activities(task_id, routine_sub_activity_id) where routine_sub_activity_id is not null
 * - Cascade deletes & ON DELETE SET NULL foreign keys
 */
function createStatefulSupabase(initialUserId: string) {
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}-${seq++}`;
  let currentUserId = initialUserId;

  const db: Record<string, Row[]> = {
    routines: [],
    routine_activities: [],
    routine_sub_activities: [],
    tasks: [],
    task_sub_activities: [],
    task_completion_records: [],
  };

  function applyFilters(rows: Row[], filters: Array<(r: Row) => boolean>) {
    return rows.filter((r) => filters.every((fn) => fn(r)));
  }

  function handleCascadeDelete(table: string, deletedIds: Set<string>) {
    if (table === 'routines') {
      const removedActs = new Set(
        db.routine_activities
          .filter((a) => deletedIds.has(String(a.routine_id)))
          .map((a) => String(a.id))
      );
      db.routine_activities = db.routine_activities.filter(
        (a) => !deletedIds.has(String(a.routine_id))
      );
      if (removedActs.size > 0) handleCascadeDelete('routine_activities', removedActs);

      for (const t of db.tasks) {
        if (t.routine_id && deletedIds.has(String(t.routine_id))) {
          t.routine_id = null;
        }
      }
    }

    if (table === 'routine_activities') {
      const removedSubs = new Set(
        db.routine_sub_activities
          .filter((s) => deletedIds.has(String(s.routine_activity_id)))
          .map((s) => String(s.id))
      );
      db.routine_sub_activities = db.routine_sub_activities.filter(
        (s) => !deletedIds.has(String(s.routine_activity_id))
      );
      if (removedSubs.size > 0) handleCascadeDelete('routine_sub_activities', removedSubs);

      for (const t of db.tasks) {
        if (t.routine_activity_id && deletedIds.has(String(t.routine_activity_id))) {
          t.routine_activity_id = null;
        }
      }
    }

    if (table === 'routine_sub_activities') {
      for (const s of db.task_sub_activities) {
        if (s.routine_sub_activity_id && deletedIds.has(String(s.routine_sub_activity_id))) {
          s.routine_sub_activity_id = null;
        }
      }
    }

    if (table === 'tasks') {
      db.task_sub_activities = db.task_sub_activities.filter(
        (s) => !deletedIds.has(String(s.task_id))
      );
    }
  }

  function matchesUniqueConflict(table: string, existing: Row, candidate: Row, onConflict?: string) {
    if (!onConflict) return false;
    if (
      table === 'tasks' &&
      onConflict === 'user_id,routine_activity_id,task_date' &&
      existing.routine_activity_id &&
      candidate.routine_activity_id
    ) {
      return (
        existing.user_id === candidate.user_id &&
        existing.routine_activity_id === candidate.routine_activity_id &&
        existing.task_date === candidate.task_date
      );
    }
    if (
      table === 'task_sub_activities' &&
      onConflict === 'task_id,routine_sub_activity_id' &&
      existing.routine_sub_activity_id &&
      candidate.routine_sub_activity_id
    ) {
      return (
        existing.task_id === candidate.task_id &&
        existing.routine_sub_activity_id === candidate.routine_sub_activity_id
      );
    }
    return false;
  }

  const client = {
    from(table: string) {
      let op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
      let payload: Row | Row[] | null = null;
      let upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
      const filters: Array<(r: Row) => boolean> = [
        // Simulate Postgres RLS enforcing user_id = auth.uid()
        (r) => r.user_id === currentUserId,
      ];
      const orders: Array<{ col: string; asc: boolean }> = [];

      const execute = async (singleMode = false): Promise<{ data: unknown; error: null }> => {
        const rows = db[table];
        const nowIso = new Date().toISOString();

        if (op === 'insert') {
          const items = (Array.isArray(payload) ? payload : [payload!]).map((item) => {
            if (item.user_id !== currentUserId) {
              throw new Error('RLS violation: user_id does not match auth.uid()');
            }
            return {
              id: item.id ?? nextId(table.slice(0, 4)),
              created_at: nowIso,
              updated_at: nowIso,
              ...item,
            };
          });
          rows.push(...items);
          return { data: singleMode ? items[0] : items, error: null };
        }

        if (op === 'upsert') {
          const items = Array.isArray(payload) ? payload : [payload!];
          const inserted: Row[] = [];
          for (const raw of items) {
            if (raw.user_id !== currentUserId) {
              throw new Error('RLS violation: user_id does not match auth.uid()');
            }
            const conflict = rows.find((existing) =>
              matchesUniqueConflict(table, existing, raw, upsertOpts.onConflict)
            );
            if (conflict) {
              if (!upsertOpts.ignoreDuplicates) {
                Object.assign(conflict, raw, { updated_at: nowIso });
                inserted.push(conflict);
              }
              continue;
            }
            const created = {
              id: raw.id ?? nextId(table.slice(0, 4)),
              created_at: nowIso,
              updated_at: nowIso,
              ...raw,
            };
            rows.push(created);
            inserted.push(created);
          }
          return { data: singleMode ? inserted[0] ?? null : inserted, error: null };
        }

        if (op === 'update') {
          const matched = applyFilters(rows, filters);
          for (const row of matched) {
            Object.assign(row, payload, { updated_at: nowIso });
          }
          return { data: singleMode ? matched[0] ?? null : matched, error: null };
        }

        if (op === 'delete') {
          const matched = applyFilters(rows, filters);
          const delIds = new Set(matched.map((r) => String(r.id)));
          db[table] = rows.filter((r) => !delIds.has(String(r.id)));
          handleCascadeDelete(table, delIds);
          return { data: matched, error: null };
        }

        // select
        let result = applyFilters(rows, filters);
        if (orders.length > 0) {
          result = [...result].sort((a, b) => {
            for (const o of orders) {
              const av = a[o.col];
              const bv = b[o.col];
              if (av === bv) continue;
              if (av === undefined || av === null) return 1;
              if (bv === undefined || bv === null) return -1;
              const cmp = av < bv ? -1 : 1;
              return o.asc ? cmp : -cmp;
            }
            return 0;
          });
        }
        return { data: singleMode ? result[0] ?? null : result, error: null };
      };

      const builder: Record<string, unknown> = {
        select() {
          return builder;
        },
        insert(p: Row | Row[]) {
          op = 'insert';
          payload = p;
          return builder;
        },
        upsert(p: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
          op = 'upsert';
          payload = p;
          upsertOpts = opts ?? {};
          return builder;
        },
        update(p: Row) {
          op = 'update';
          payload = p;
          return builder;
        },
        delete() {
          op = 'delete';
          return builder;
        },
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return builder;
        },
        neq(col: string, val: unknown) {
          filters.push((r) => r[col] !== val);
          return builder;
        },
        gte(col: string, val: unknown) {
          filters.push((r) => String(r[col] ?? '') >= String(val));
          return builder;
        },
        in(col: string, vals: unknown[]) {
          const set = new Set(vals);
          filters.push((r) => set.has(r[col]));
          return builder;
        },
        not(col: string, operator: string, val?: unknown) {
          if (operator === 'is' && val === null) {
            filters.push((r) => r[col] !== null && r[col] !== undefined);
          } else if (operator === 'in' && typeof val === 'string') {
            const items = val.replace(/[()]/g, '').split(',').filter(Boolean);
            const set = new Set(items);
            filters.push((r) => !set.has(String(r[col])));
          }
          return builder;
        },
        order(col: string, opts?: { ascending?: boolean }) {
          orders.push({ col, asc: opts?.ascending ?? true });
          return builder;
        },
        single() {
          return execute(true);
        },
        then(resolve: (val: { data: unknown; error: null }) => void, reject?: (err: unknown) => void) {
          return execute(false).then(resolve, reject);
        },
      };

      return builder;
    },
  };

  return {
    supabase: client as unknown as SupabaseClient,
    db: db as unknown as {
      routines: Routine[];
      routine_activities: RoutineActivity[];
      routine_sub_activities: RoutineSubActivity[];
      tasks: Task[];
      task_sub_activities: TaskSubActivity[];
      task_completion_records: Array<Record<string, unknown>>;
    },
    setAuthUser(uid: string) {
      currentUserId = uid;
    },
  };
}

describe('Hierarchical Activities, Sub-Activities, Weekday Routines & RLS Scenarios', () => {
  it('covers scenarios 1–13 end-to-end without duplication or auto-completion', async () => {
    const { supabase, db, setAuthUser } = createStatefulSupabase('user-1');

    // Scenario 1 & 2 & 3: Create Monday main activity (4 sub-activities) and different Tuesday main activity (3 sub-activities), generate for Dec 2026 with skipped date
    const createRes = await createRoutineAndGenerateTasks(supabase, 'user-1', {
      name: 'December Balanced Week',
      description: 'Weekday-specific routine',
      start_date: '2026-12-01',
      end_date: '2026-12-31',
      skipped_dates: ['2026-12-28'], // Skip Monday Dec 28
      activities: [
        {
          title: 'Exercise',
          description: 'Full morning routine',
          notes: 'Warm up properly',
          category: 'Health & Fitness',
          priority: 'High',
          start_time: '07:00',
          end_time: '08:30',
          crosses_midnight: false,
          weekday: 1, // Monday
          repeat_pattern: 'custom',
          repeat_days: [1],
          sub_activities: [
            { title: 'Dumbbell workout', duration_minutes: 25, notes: '3 sets' },
            { title: 'Squats', duration_minutes: 20, notes: '4 sets of 12' },
            { title: 'Push-ups', duration_minutes: 15, notes: null },
            { title: 'Stretching', duration_minutes: 15, notes: 'Cool down' },
          ],
        },
        {
          title: 'Personal Development',
          description: 'Deep learning session',
          notes: 'Keep phone away',
          category: 'Learning',
          priority: 'High',
          start_time: '07:00',
          end_time: '08:30',
          crosses_midnight: false,
          weekday: 2, // Tuesday
          repeat_pattern: 'custom',
          repeat_days: [2],
          sub_activities: [
            { title: 'Reading', duration_minutes: 30, notes: null },
            { title: 'Note-taking', duration_minutes: 30, notes: null },
            { title: 'Revision', duration_minutes: 30, notes: null },
          ],
        },
      ],
    });

    expect(createRes.error).toBeNull();
    expect(createRes.routine).not.toBeNull();

    // Dec 2026 Mondays: 7, 14, 21, 28 (28 skipped => 3 Mondays)
    // Dec 2026 Tuesdays: 1, 8, 15, 22, 29 (5 Tuesdays)
    const mondayTasks = db.tasks.filter((t) => t.title === 'Exercise');
    const tuesdayTasks = db.tasks.filter((t) => t.title === 'Personal Development');
    expect(mondayTasks.map((t) => t.task_date)).toEqual(['2026-12-07', '2026-12-14', '2026-12-21']);
    expect(tuesdayTasks.map((t) => t.task_date)).toEqual([
      '2026-12-01',
      '2026-12-08',
      '2026-12-15',
      '2026-12-22',
      '2026-12-29',
    ]);

    // Scenario 4: Verify Monday and Tuesday retain different activities & sub-activities (and appear as 1 main task each)
    const dec7MainTasks = db.tasks.filter((t) => t.task_date === '2026-12-07');
    const dec8MainTasks = db.tasks.filter((t) => t.task_date === '2026-12-08');
    expect(dec7MainTasks).toHaveLength(1);
    expect(dec8MainTasks).toHaveLength(1);
    expect(dec7MainTasks[0].title).toBe('Exercise');
    expect(dec8MainTasks[0].title).toBe('Personal Development');

    const dec7Subs = (await fetchSubActivitiesForTasks(supabase, 'user-1', [dec7MainTasks[0].id])).data;
    const dec8Subs = (await fetchSubActivitiesForTasks(supabase, 'user-1', [dec8MainTasks[0].id])).data;
    expect(dec7Subs.map((s) => s.title)).toEqual([
      'Dumbbell workout',
      'Squats',
      'Push-ups',
      'Stretching',
    ]);
    expect(dec8Subs.map((s) => s.title)).toEqual(['Reading', 'Note-taking', 'Revision']);

    // Scenario 13: Re-generating for the same range produces 0 duplicates
    const dupRes = await generateRoutineTasksForRange(
      supabase,
      'user-1',
      createRes.routine!,
      db.routine_activities,
      db.routine_sub_activities,
      { startDate: '2026-12-01', endDate: '2026-12-31', skippedDates: ['2026-12-28'] }
    );
    expect(dupRes.error).toBeNull();
    expect(dupRes.generatedCount).toBe(0);
    expect(db.tasks).toHaveLength(8); // still 3 Mon + 5 Tue

    // Scenario 5, 6, 7: Complete all 4 sub-activities on Dec 7; main activity must NOT auto-complete!
    for (let i = 0; i < 3; i++) {
      await toggleTaskSubActivityCompletion(supabase, 'user-1', dec7Subs[i].id, true);
    }
    let updatedDec7Subs = (await fetchSubActivitiesForTasks(supabase, 'user-1', [dec7MainTasks[0].id])).data;
    expect(computeSubActivityProgress(updatedDec7Subs)).toEqual({
      completed: 3,
      total: 4,
      percentage: 75,
    });
    expect(db.tasks.find((t) => t.id === dec7MainTasks[0].id)?.status).toBe('Not Started');

    // Complete 4th sub-activity (4/4 = 100%)
    await toggleTaskSubActivityCompletion(supabase, 'user-1', dec7Subs[3].id, true);
    updatedDec7Subs = (await fetchSubActivitiesForTasks(supabase, 'user-1', [dec7MainTasks[0].id])).data;
    expect(computeSubActivityProgress(updatedDec7Subs)).toEqual({
      completed: 4,
      total: 4,
      percentage: 100,
    });
    // Still NOT auto-completed!
    expect(db.tasks.find((t) => t.id === dec7MainTasks[0].id)?.status).toBe('Not Started');

    // Dashboard stats count main activities separately from sub-activities (0/1 main completed = 0%)
    const statsBeforeMainCheck = computeDailyProductivity(
      db.tasks.filter((t) => t.task_date === '2026-12-07'),
      new Date('2026-12-07T08:00:00Z'),
      'UTC'
    );
    expect(statsBeforeMainCheck.totalPlanned).toBe(1);
    expect(statsBeforeMainCheck.completedCount).toBe(0);
    expect(statsBeforeMainCheck.completionPercentage).toBe(0);

    // Scenario 8 & 9: Manually complete main activity and verify persistence
    await toggleManualTaskCompletion(supabase, 'user-1', dec7MainTasks[0], true);
    const persistedMain = db.tasks.find((t) => t.id === dec7MainTasks[0].id)!;
    expect(persistedMain.status).toBe('Completed');
    expect(persistedMain.completed_at).not.toBeNull();
    expect(db.task_completion_records).toHaveLength(1);

    // Scenario 10: Edit ONE daily instance (Dec 8 Tuesday) & add/edit/reorder/delete sub-activities without modifying weekly template
    await updateExistingTask(
      supabase,
      'user-1',
      dec8MainTasks[0].id,
      {
        title: 'Personal Development (Custom Dec 8)',
        task_date: '2026-12-08',
        start_time: '08:00',
        end_time: '09:30',
        crosses_midnight: false,
        category: 'Learning',
        priority: 'Critical',
        reminder_minutes: 10,
        recurrence_rule: 'none',
      },
      true
    );
    const addedSub = await addTaskSubActivity(
      supabase,
      'user-1',
      dec8MainTasks[0].id,
      { title: 'Mock Quiz', duration_minutes: 15, notes: 'Practice' },
      4
    );
    expect(addedSub.subActivity?.title).toBe('Mock Quiz');
    await updateTaskSubActivity(supabase, 'user-1', addedSub.subActivity!.id, dec8MainTasks[0].id, {
      title: 'Mock Quiz Updated',
      duration_minutes: 20,
      notes: 'Timed',
    });
    await reorderTaskSubActivities(supabase, 'user-1', dec8MainTasks[0].id, [
      addedSub.subActivity!.id,
      dec8Subs[0].id,
      dec8Subs[1].id,
      dec8Subs[2].id,
    ]);
    await deleteTaskSubActivity(supabase, 'user-1', dec8Subs[2].id, dec8MainTasks[0].id);

    const dec8AfterEdit = db.tasks.find((t) => t.id === dec8MainTasks[0].id)!;
    expect(dec8AfterEdit.is_routine_exception).toBe(true);
    // Other Tuesday instances & weekly template remain unchanged
    expect(db.tasks.find((t) => t.task_date === '2026-12-15')?.title).toBe('Personal Development');
    expect(db.routine_activities.find((a) => a.weekday === 2)?.title).toBe('Personal Development');

    // Scenario 11 & 12: Change weekly template on 2026-12-10 and apply to future dates (>= 2026-12-10)
    // Mark Dec 14 Monday's first sub-activity completed BEFORE template update to ensure partial progress is also preserved,
    // and keep Dec 7 completed (past) and Dec 8 customized!
    const dec14Task = db.tasks.find((t) => t.task_date === '2026-12-14')!;
    const dec14Subs = (await fetchSubActivitiesForTasks(supabase, 'user-1', [dec14Task.id])).data;
    await toggleTaskSubActivityCompletion(supabase, 'user-1', dec14Subs[0].id, true);

    const applyRes = await updateRoutineAndApplyFutureTasks(
      supabase,
      'user-1',
      createRes.routine!.id,
      {
        name: 'December Balanced Week v2',
        start_date: '2026-12-01',
        end_date: '2026-12-31',
        skipped_dates: ['2026-12-28'],
        activities: [
          {
            title: 'Exercise v2',
            category: 'Health & Fitness',
            priority: 'High',
            start_time: '06:30',
            end_time: '08:00',
            crosses_midnight: false,
            weekday: 1,
            repeat_pattern: 'custom',
            repeat_days: [1],
            sub_activities: [
              { title: 'Jogging', duration_minutes: 30, notes: null },
              { title: 'Stretching', duration_minutes: 15, notes: null },
            ],
          },
          {
            title: 'Personal Development v2',
            category: 'Learning',
            priority: 'High',
            start_time: '07:00',
            end_time: '08:30',
            crosses_midnight: false,
            weekday: 2,
            repeat_pattern: 'custom',
            repeat_days: [2],
            sub_activities: [
              { title: 'Reading', duration_minutes: 45, notes: null },
              { title: 'System Design', duration_minutes: 45, notes: null },
            ],
          },
        ],
      },
      '2026-12-10'
    );
    expect(applyRes.error).toBeNull();

    // Past completed Dec 7 remains intact with its 4 completed sub-activities & completion record!
    expect(db.tasks.find((t) => t.task_date === '2026-12-07')?.status).toBe('Completed');
    expect(db.tasks.find((t) => t.task_date === '2026-12-07')?.title).toBe('Exercise');
    const dec7SubsAfter = (await fetchSubActivitiesForTasks(supabase, 'user-1', [dec7MainTasks[0].id])).data;
    expect(dec7SubsAfter).toHaveLength(4);
    expect(dec7SubsAfter.every((s) => s.is_completed)).toBe(true);

    // Past customized Dec 8 remains intact
    expect(db.tasks.find((t) => t.task_date === '2026-12-08')?.title).toBe(
      'Personal Development (Custom Dec 8)'
    );

    // Future Dec 14 (had completed sub-activity) was preserved
    expect(db.tasks.find((t) => t.task_date === '2026-12-14')?.title).toBe('Exercise');

    // Future uncompleted Dec 21 & Dec 15/22/29 received the updated template & sub-activities!
    const dec21 = db.tasks.find((t) => t.task_date === '2026-12-21')!;
    expect(dec21.title).toBe('Exercise v2');
    expect(dec21.start_time).toBe('06:30');
    const dec21Subs = (await fetchSubActivitiesForTasks(supabase, 'user-1', [dec21.id])).data;
    expect(dec21Subs.map((s) => s.title)).toEqual(['Jogging', 'Stretching']);

    const dec15 = db.tasks.find((t) => t.task_date === '2026-12-15')!;
    expect(dec15.title).toBe('Personal Development v2');
    const dec15Subs = (await fetchSubActivitiesForTasks(supabase, 'user-1', [dec15.id])).data;
    expect(dec15Subs.map((s) => s.title)).toEqual(['Reading', 'System Design']);

    // Scenario 14: User data isolation (User 2 cannot read or mutate User 1's data)
    setAuthUser('user-2');
    const user2Subs = await fetchSubActivitiesForTasks(supabase, 'user-2', [dec7MainTasks[0].id]);
    expect(user2Subs.data).toHaveLength(0);
    const user2Toggle = await toggleTaskSubActivityCompletion(
      supabase,
      'user-2',
      dec7Subs[0].id,
      false
    );
    expect(user2Toggle.subActivity).toBeNull();
  });

  it('enforces RLS policies, ownership checks, and tasks recursion fix across SQL migrations', () => {
    const migration1Path = path.join(
      process.cwd(),
      'supabase',
      'migrations',
      '20261205000001_hierarchical_activities_and_weekly_routines.sql'
    );
    const sql1 = fs.readFileSync(migration1Path, 'utf8');

    expect(sql1).toContain('alter table public.routine_sub_activities enable row level security');
    expect(sql1).toContain('alter table public.task_sub_activities enable row level security');
    expect(sql1).toContain('auth.uid() = user_id');
    expect(sql1).toContain('uq_task_sub_activities_task_template');
    expect(sql1).toContain('skipped_dates date[]');
    expect(sql1).toContain('weekday integer');

    const migration2Path = path.join(
      process.cwd(),
      'supabase',
      'migrations',
      '20261205000002_fix_tasks_rls_recursion.sql'
    );
    const sql2 = fs.readFileSync(migration2Path, 'utf8');
    expect(sql2).toContain('create or replace function public.user_owns_task(p_task_id uuid)');
    expect(sql2).toContain('security definer');
    expect(sql2).toContain('public.user_owns_task(rescheduled_from_id)');
  });

  it('preserves future Routine (Edited) days even when weekly template changes both title and time, and supports applyScope', async () => {
    const { supabase, db } = createStatefulSupabase('user-1');

    // 1. Generate Monday Exercise across Dec 2026 (Dec 7, 14, 21, 28)
    const created = await createRoutineAndGenerateTasks(supabase, 'user-1', {
      name: 'Workout Routine',
      start_date: '2026-12-01',
      end_date: '2026-12-31',
      activities: [
        {
          title: 'Exercise',
          category: 'Health & Fitness',
          priority: 'High',
          start_time: '07:00',
          end_time: '08:30',
          crosses_midnight: false,
          weekday: 1,
          repeat_pattern: 'custom',
          repeat_days: [1],
          sub_activities: [
            { title: 'Dumbbell workout', duration_minutes: 25 },
            { title: 'Squats', duration_minutes: 20 },
          ],
        },
      ],
    });
    expect(created.error).toBeNull();
    const monAct = db.routine_activities[0];

    // Complete historical Dec 7 AND toggle/undo tests on Dec 7
    const dec7 = db.tasks.find((t) => t.task_date === '2026-12-07')!;
    const dec7Subs = db.task_sub_activities.filter((s) => s.task_id === dec7.id);
    for (const s of dec7Subs) {
      await toggleTaskSubActivityCompletion(supabase, 'user-1', s.id, true);
    }
    expect(db.tasks.find((t) => t.id === dec7.id)?.status).toBe('Not Started');
    await toggleManualTaskCompletion(supabase, 'user-1', dec7, true);
    expect(db.tasks.find((t) => t.id === dec7.id)?.status).toBe('Completed');

    // Uncheck one sub-activity after Main Activity completion: progress drops to 50%, Main stays Completed!
    await toggleTaskSubActivityCompletion(supabase, 'user-1', dec7Subs[0].id, false);
    expect(
      computeSubActivityProgress(db.task_sub_activities.filter((s) => s.task_id === dec7.id))
    ).toEqual({ completed: 1, total: 2, percentage: 50 });
    expect(db.tasks.find((t) => t.id === dec7.id)?.status).toBe('Completed');

    // Uncheck Main Activity and re-check
    await toggleManualTaskCompletion(supabase, 'user-1', db.tasks.find((t) => t.id === dec7.id)!, false);
    expect(db.tasks.find((t) => t.id === dec7.id)?.status).toBe('Not Started');
    await toggleManualTaskCompletion(supabase, 'user-1', db.tasks.find((t) => t.id === dec7.id)!, true);
    expect(db.tasks.find((t) => t.id === dec7.id)?.status).toBe('Completed');

    // 2 & 3. Edit future Monday Dec 21 daily instance (both title AND time!) -> becomes Routine (Edited)
    const dec21 = db.tasks.find((t) => t.task_date === '2026-12-21')!;
    await updateExistingTask(
      supabase,
      'user-1',
      dec21.id,
      {
        title: 'Outdoor Run (Custom Dec 21)',
        task_date: '2026-12-21',
        start_time: '09:00',
        end_time: '10:00',
        crosses_midnight: false,
        category: 'Health & Fitness',
        priority: 'High',
        reminder_minutes: 10,
        recurrence_rule: 'none',
      },
      true
    );
    expect(db.tasks.find((t) => t.id === dec21.id)?.is_routine_exception).toBe(true);

    // 4. Update the weekly template (preserve monAct.id, change title AND time) with applyScope='tomorrow' on 2026-12-14
    // Note: Dec 14 is 'todayStr', so applyScope='tomorrow' leaves Dec 14 untouched and updates Dec 28 (while Dec 21 stays Routine (Edited) with NO duplicate!)
    const updRes = await updateRoutineAndApplyFutureTasks(
      supabase,
      'user-1',
      created.routine!.id,
      {
        name: 'Workout Routine v2',
        start_date: '2026-12-01',
        end_date: '2026-12-31',
        activities: [
          {
            id: monAct.id,
            title: 'Morning Workout v2',
            category: 'Health & Fitness',
            priority: 'High',
            start_time: '06:30',
            end_time: '08:00',
            crosses_midnight: false,
            weekday: 1,
            repeat_pattern: 'custom',
            repeat_days: [1],
            sub_activities: [{ title: 'Kettlebell flow', duration_minutes: 40 }],
          },
        ],
      },
      '2026-12-14',
      'tomorrow'
    );
    expect(updRes.error).toBeNull();

    // 5. Dec 21 must have ONLY ONE task (the edited one), unchanged!
    const dec21Tasks = db.tasks.filter((t) => t.task_date === '2026-12-21');
    expect(dec21Tasks).toHaveLength(1);
    expect(dec21Tasks[0].title).toBe('Outdoor Run (Custom Dec 21)');
    expect(dec21Tasks[0].start_time).toBe('09:00');
    expect(dec21Tasks[0].is_routine_exception).toBe(true);

    // Dec 14 was left untouched because applyScope='tomorrow'
    expect(db.tasks.find((t) => t.task_date === '2026-12-14')?.title).toBe('Exercise');

    // 6 & 7. Dec 28 received the updated template
    const dec28 = db.tasks.find((t) => t.task_date === '2026-12-28')!;
    expect(dec28.title).toBe('Morning Workout v2');
    expect(dec28.start_time).toBe('06:30');
    expect(db.task_sub_activities.filter((s) => s.task_id === dec28.id).map((s) => s.title)).toEqual([
      'Kettlebell flow',
    ]);

    // 8. Completed Dec 7 remained untouched
    expect(db.tasks.find((t) => t.task_date === '2026-12-07')?.status).toBe('Completed');
    expect(db.tasks.find((t) => t.task_date === '2026-12-07')?.title).toBe('Exercise');

    // template_only leaves scheduled days untouched
    await updateRoutineAndApplyFutureTasks(
      supabase,
      'user-1',
      created.routine!.id,
      {
        name: 'Workout Routine v3',
        start_date: '2026-12-01',
        end_date: '2026-12-31',
        activities: [
          {
            id: monAct.id,
            title: 'Evening Yoga v3',
            category: 'Health & Fitness',
            priority: 'Low',
            start_time: '19:00',
            end_time: '20:00',
            crosses_midnight: false,
            weekday: 1,
            repeat_pattern: 'custom',
            repeat_days: [1],
            sub_activities: [],
          },
        ],
      },
      '2026-12-14',
      'template_only'
    );
    expect(db.tasks.find((t) => t.task_date === '2026-12-28')?.title).toBe('Morning Workout v2');
  });
});
