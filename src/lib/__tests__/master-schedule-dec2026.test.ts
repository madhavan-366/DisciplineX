import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { computeMonthlyAnalytics } from '@/lib/analytics';
import {
  buildDecember2026DayActivities,
  buildDecember2026RoutineInput,
  DECEMBER_2026_END_DATE,
  DECEMBER_2026_ROUTINE_NAME,
  DECEMBER_2026_START_DATE,
  ensureDecember2026MasterRoutine,
  LEGACY_DECEMBER_2026_ROUTINE_NAME,
} from '@/lib/master-schedule-dec2026';
import {
  addTaskSubActivity,
  fetchSubActivitiesForTasks,
  toggleTaskSubActivityCompletion,
} from '@/lib/supabase/sub-activities';
import { toggleManualTaskCompletion } from '@/lib/supabase/tasks';
import type {
  Routine,
  RoutineActivity,
  RoutineSubActivity,
  Task,
  TaskSubActivity,
} from '@/types/database';

type Row = Record<string, unknown> & { id?: string };

function createMockSupabase(userId: string) {
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}-${seq++}`;
  const db: Record<string, Row[]> = {
    routines: [],
    routine_activities: [],
    routine_sub_activities: [],
    tasks: [],
    task_sub_activities: [],
    task_completion_records: [],
  };

  function matchesUnique(table: string, existing: Row, candidate: Row, onConflict?: string) {
    if (table === 'tasks' && onConflict === 'user_id,routine_activity_id,task_date') {
      return (
        existing.user_id === candidate.user_id &&
        existing.routine_activity_id &&
        existing.routine_activity_id === candidate.routine_activity_id &&
        existing.task_date === candidate.task_date
      );
    }
    if (table === 'task_sub_activities' && onConflict === 'task_id,routine_sub_activity_id') {
      return (
        existing.task_id === candidate.task_id &&
        existing.routine_sub_activity_id &&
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
      const filters: Array<(r: Row) => boolean> = [(r) => r.user_id === userId];
      const orders: Array<{ col: string; asc: boolean }> = [];
      let rowLimit: number | null = null;

      const execute = async (mode: 'many' | 'single' | 'maybeSingle') => {
        const rows = db[table];
        const nowIso = new Date().toISOString();

        if (op === 'insert') {
          const items = (Array.isArray(payload) ? payload : [payload!]).map((item) => ({
            id: item.id ?? nextId(table.slice(0, 4)),
            created_at: nowIso,
            updated_at: nowIso,
            ...item,
          }));
          rows.push(...items);
          return { data: mode === 'many' ? items : items[0], error: null };
        }

        if (op === 'upsert') {
          const items = Array.isArray(payload) ? payload : [payload!];
          const inserted: Row[] = [];
          for (const raw of items) {
            const conflict = rows.find((ex) =>
              matchesUnique(table, ex, raw, upsertOpts.onConflict)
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
          return { data: mode === 'many' ? inserted : inserted[0] ?? null, error: null };
        }

        if (op === 'update') {
          const matched = rows.filter((r) => filters.every((fn) => fn(r)));
          for (const row of matched) Object.assign(row, payload, { updated_at: nowIso });
          return { data: mode === 'many' ? matched : matched[0] ?? null, error: null };
        }

        if (op === 'delete') {
          const matched = rows.filter((r) => filters.every((fn) => fn(r)));
          const delIds = new Set(matched.map((r) => String(r.id)));
          db[table] = rows.filter((r) => !delIds.has(String(r.id)));
          if (table === 'tasks') {
            db.task_sub_activities = db.task_sub_activities.filter(
              (s) => !delIds.has(String(s.task_id))
            );
          }
          return { data: matched, error: null };
        }

        let res = rows.filter((r) => filters.every((fn) => fn(r)));
        if (orders.length > 0) {
          res = [...res].sort((a, b) => {
            for (const o of orders) {
              if (a[o.col] === b[o.col]) continue;
              const cmp = String(a[o.col] ?? '') < String(b[o.col] ?? '') ? -1 : 1;
              return o.asc ? cmp : -cmp;
            }
            return 0;
          });
        }
        if (rowLimit !== null) {
          res = res.slice(0, rowLimit);
        }
        return { data: mode === 'many' ? res : res[0] ?? null, error: null };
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
        lte(col: string, val: unknown) {
          filters.push((r) => String(r[col] ?? '') <= String(val));
          return builder;
        },
        not(col: string, operator: string, val?: unknown) {
          if (operator === 'is' && val === null) {
            filters.push((r) => r[col] !== null && r[col] !== undefined);
          }
          return builder;
        },
        in(col: string, vals: unknown[]) {
          const set = new Set(vals);
          filters.push((r) => set.has(r[col]));
          return builder;
        },
        order(col: string, opts?: { ascending?: boolean }) {
          orders.push({ col, asc: opts?.ascending ?? true });
          return builder;
        },
        limit(n: number) {
          rowLimit = n;
          return builder;
        },
        single() {
          return execute('single');
        },
        maybeSingle() {
          return execute('maybeSingle');
        },
        then(
          resolve: (val: { data: unknown; error: null }) => void,
          reject?: (err: unknown) => void
        ) {
          return execute('many').then(resolve, reject);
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
  };
}

describe('December 6–31, 2026 Master Routine', () => {
  it('defines all 17 daily time blocks, exact weekday workouts, and weekly face/scalp treatments', () => {
    const input = buildDecember2026RoutineInput();
    expect(input.name).toBe(DECEMBER_2026_ROUTINE_NAME);
    expect(input.start_date).toBe('2026-12-06');
    expect(input.end_date).toBe('2026-12-31');
    expect(DECEMBER_2026_START_DATE).toBe('2026-12-06');
    expect(DECEMBER_2026_END_DATE).toBe('2026-12-31');
    expect(input.activities).toHaveLength(17 * 7);

    // Verify exact 17 time blocks on any day
    const mon = buildDecember2026DayActivities(1);
    expect(mon.map((a) => `${a.start_time}-${a.end_time}`)).toEqual([
      '06:30-06:45',
      '06:45-07:05',
      '07:10-09:00',
      '09:00-09:15',
      '09:20-10:00',
      '10:00-11:00',
      '11:00-13:45',
      '13:45-14:30',
      '14:30-16:30',
      '16:30-17:00',
      '17:00-18:00',
      '18:00-18:45',
      '18:50-19:20',
      '19:25-21:00',
      '21:00-21:30',
      '21:30-22:00',
      '22:30-06:30',
    ]);

    // Placement & Communication tasks have 0 pre-populated subtasks
    for (const title of [
      'Placement Preparation – Block 1',
      'Placement Preparation – Block 2',
      'Communication Practice',
      'Job Applications & Study',
    ]) {
      const act = mon.find((a) => a.title === title)!;
      expect(act).toBeDefined();
      expect(act.sub_activities).toEqual([]);
    }

    // Monday (1) & Thursday (4) – Chest & Arm Bulk (8 subtasks) + Besan face mask
    for (const dow of [1, 4]) {
      const day = buildDecember2026DayActivities(dow);
      const workout = day.find((a) => a.start_time === '07:10')!;
      expect(workout.title).toContain('Chest & Arm Bulk');
      expect(workout.sub_activities).toHaveLength(8);
      expect(workout.sub_activities?.[0].title).toContain('Dumbbell Floor Press');
      expect(workout.sub_activities?.[7].title).toContain('Dumbbell Hammer Curls');

      const care = day.find((a) => a.start_time === '16:30')!;
      expect(care.title).toContain('Besan + Curd + Turmeric + Honey');
      expect(care.description).toContain('10–12 minutes');
    }

    // Tuesday (2) & Friday (5) – Legs, Shoulders & Core (8 subtasks) + Rice flour + Aloe Vera Gel
    for (const dow of [2, 5]) {
      const day = buildDecember2026DayActivities(dow);
      const workout = day.find((a) => a.start_time === '07:10')!;
      expect(workout.title).toContain('Legs, Shoulders & Core');
      expect(workout.sub_activities).toHaveLength(8);
      expect(workout.sub_activities?.[0].title).toContain('Dumbbell Goblet Squats');
      expect(workout.sub_activities?.[7].title).toContain('Lying Leg Raises');

      const care = day.find((a) => a.start_time === '16:30')!;
      expect(care.description).toContain('Rice flour + Pure Aloe Vera Gel');
      expect(care.description).toContain('Leave-on as appropriate');
    }

    // Wednesday (3) & Saturday (6) – Indoor Cardio & Core (17 subtasks) + Curry Leaf + Coconut Oil scalp massage
    for (const dow of [3, 6]) {
      const day = buildDecember2026DayActivities(dow);
      const workout = day.find((a) => a.start_time === '07:10')!;
      expect(workout.title).toContain('Indoor Cardio & Core');
      expect(workout.sub_activities).toHaveLength(17);

      const care = day.find((a) => a.start_time === '16:30')!;
      expect(care.description).toContain('Curry Leaf + Coconut Oil scalp massage');
      expect(care.description).toContain('30–45 minutes');
      expect(care.notes?.toLowerCase()).toContain('mild shampoo');
    }

    // Thursday (4) & Sunday (0) following Wed/Sat scalp massage note mild shampoo only if needed
    for (const dow of [4, 0]) {
      const day = buildDecember2026DayActivities(dow);
      const freshness = day.find((a) => a.start_time === '09:00')!;
      expect(freshness.description?.toLowerCase()).toContain('mild shampoo');
    }

    // Sunday (0) – Full Recovery & Weekly Preparation + Amla/Bhringraj + Cleanser/Moisturizer/Sunscreen
    const sun = buildDecember2026DayActivities(0);
    const sunWorkout = sun.find((a) => a.start_time === '07:10')!;
    expect(sunWorkout.title).toContain('Full Recovery & Weekly Preparation');
    expect(sunWorkout.sub_activities?.map((s) => s.title)).toEqual([
      'No structured workout',
      'Light stretching only',
      'Amla + Bhringraj scalp mask – 20 minutes',
      'Batch-boil eggs',
      'Marinate chicken for Monday–Wednesday',
    ]);
    const sunCare = sun.find((a) => a.start_time === '16:30')!;
    expect(sunCare.description).toContain('Cleanser + Moisturizer + Sunscreen only');

    // Sleep crosses midnight (22:30 -> 06:30)
    const sleep = sun.find((a) => a.title === 'Sleep')!;
    expect(sleep.start_time).toBe('22:30');
    expect(sleep.end_time).toBe('06:30');
    expect(sleep.crosses_midnight).toBe(true);
  });

  it('generates ONLY Dec 6–31 idempotently (26 days), preserves Dec 1–5 & completed history, and supports per-date study customization', async () => {
    const { supabase, db } = createMockSupabase('user-dec');

    // Seed pre-existing Dec 1–5 legacy tasks, an unrelated routine, and a completed Dec 7 task
    db.routines.push(
      {
        id: 'unrelated-routine',
        user_id: 'user-dec',
        name: 'December improvement',
        description: 'Existing user routine',
        start_date: '2026-12-06',
        end_date: '2026-12-31',
        skipped_dates: [],
        is_active: true,
        created_at: '',
        updated_at: '',
      },
      {
        id: 'legacy-routine',
        user_id: 'user-dec',
        name: LEGACY_DECEMBER_2026_ROUTINE_NAME,
        description: 'Legacy Dec 1-31 routine',
        start_date: '2026-12-01',
        end_date: '2026-12-31',
        skipped_dates: [],
        is_active: true,
        created_at: '',
        updated_at: '',
      }
    );

    db.tasks.push(
      {
        id: 'dec2-untouched',
        user_id: 'user-dec',
        title: 'Old Dec 2 Task',
        description: null,
        task_date: '2026-12-02',
        start_time: '06:30',
        end_time: '06:45',
        crosses_midnight: false,
        category: 'Personal',
        priority: 'High',
        status: 'Not Started',
        reminder_minutes: 10,
        recurrence_rule: 'none',
        recurrence_group_id: null,
        routine_id: 'legacy-routine',
        routine_activity_id: null,
        is_routine_exception: false,
        completion_notes: null,
        missed_reason: null,
        rescheduled_from_id: null,
        rescheduled_to_date: null,
        is_rescheduled: false,
        timer_started_at: null,
        accumulated_seconds: 0,
        completed_at: null,
        created_at: '',
        updated_at: '',
      },
      {
        id: 'dec7-completed-history',
        user_id: 'user-dec',
        title: 'Main Workout – Upper Body & Arm Bulk',
        description: null,
        task_date: '2026-12-07',
        start_time: '07:10',
        end_time: '08:45',
        crosses_midnight: false,
        category: 'Health & Fitness',
        priority: 'High',
        status: 'Completed',
        reminder_minutes: 10,
        recurrence_rule: 'none',
        recurrence_group_id: null,
        routine_id: 'legacy-routine',
        routine_activity_id: null,
        is_routine_exception: false,
        completion_notes: null,
        missed_reason: null,
        rescheduled_from_id: null,
        rescheduled_to_date: null,
        is_rescheduled: false,
        timer_started_at: null,
        accumulated_seconds: 0,
        completed_at: '2026-12-07T03:25:05Z',
        created_at: '',
        updated_at: '',
      },
      {
        id: 'dec8-legacy-uncompleted',
        user_id: 'user-dec',
        title: 'Legacy Uncompleted Dec 8',
        description: null,
        task_date: '2026-12-08',
        start_time: '07:10',
        end_time: '08:00',
        crosses_midnight: false,
        category: 'Health & Fitness',
        priority: 'High',
        status: 'Not Started',
        reminder_minutes: 10,
        recurrence_rule: 'none',
        recurrence_group_id: null,
        routine_id: 'legacy-routine',
        routine_activity_id: null,
        is_routine_exception: false,
        completion_notes: null,
        missed_reason: null,
        rescheduled_from_id: null,
        rescheduled_to_date: null,
        is_rescheduled: false,
        timer_started_at: null,
        accumulated_seconds: 0,
        completed_at: null,
        created_at: '',
        updated_at: '',
      }
    );

    const first = await ensureDecember2026MasterRoutine(supabase, 'user-dec');
    expect(first.error).toBeNull();
    expect(first.created).toBe(true);
    // 26 days (Dec 6-31) * 17 activities = 442 new tasks
    expect(first.generatedCount).toBe(442);

    const newRoutineTasks = db.tasks.filter((t) => t.routine_id === first.routine!.id);
    expect(newRoutineTasks).toHaveLength(442);
    expect(db.task_sub_activities).toHaveLength(285);

    // Dec 1-5 untouched, Jan 2027 empty, unrelated routine untouched, completed Dec 7 preserved
    expect(db.tasks.find((t) => t.id === 'dec2-untouched')).toBeDefined();
    expect(newRoutineTasks.some((t) => t.task_date < '2026-12-06')).toBe(false);
    expect(newRoutineTasks.some((t) => t.task_date > '2026-12-31')).toBe(false);
    expect(db.tasks.find((t) => t.id === 'dec7-completed-history')?.status).toBe('Completed');
    expect(db.tasks.find((t) => t.id === 'dec8-legacy-uncompleted')).toBeUndefined();
    expect(db.routines.find((r) => r.id === 'unrelated-routine')?.is_active).toBe(true);

    // Running again creates 0 duplicates
    const second = await ensureDecember2026MasterRoutine(supabase, 'user-dec');
    expect(second.error).toBeNull();
    expect(second.created).toBe(false);
    expect(second.generatedCount).toBe(0);
    expect(db.tasks.filter((t) => t.routine_id === first.routine!.id)).toHaveLength(442);

    // Dec 6 (Sunday) has Full Recovery & Weekly Preparation
    const dec6Workout = newRoutineTasks.find(
      (t) => t.task_date === '2026-12-06' && t.start_time === '07:10'
    )!;
    expect(dec6Workout.title).toContain('Full Recovery & Weekly Preparation');

    // Dec 7 (Mon) has Chest & Arm Bulk, Dec 8 (Tue) has Legs, Shoulders & Core
    const dec7Workout = newRoutineTasks.find(
      (t) => t.task_date === '2026-12-07' && t.start_time === '07:10'
    )!;
    const dec8Workout = newRoutineTasks.find(
      (t) => t.task_date === '2026-12-08' && t.start_time === '07:10'
    )!;
    expect(dec7Workout.title).toContain('Chest & Arm Bulk');
    expect(dec8Workout.title).toContain('Legs, Shoulders & Core');

    // Study customization differs between Dec 7 and Dec 8
    const dec7Prep1 = newRoutineTasks.find(
      (t) => t.task_date === '2026-12-07' && t.title === 'Placement Preparation – Block 1'
    )!;
    const dec8Prep1 = newRoutineTasks.find(
      (t) => t.task_date === '2026-12-08' && t.title === 'Placement Preparation – Block 1'
    )!;
    const sub7 = await addTaskSubActivity(
      supabase,
      'user-dec',
      dec7Prep1.id,
      { title: 'DSA and Python practice', duration_minutes: 120 },
      1
    );
    await addTaskSubActivity(
      supabase,
      'user-dec',
      dec8Prep1.id,
      { title: 'SQL and DBMS', duration_minutes: 90 },
      1
    );

    const dec7Subs = (await fetchSubActivitiesForTasks(supabase, 'user-dec', [dec7Prep1.id])).data;
    const dec8Subs = (await fetchSubActivitiesForTasks(supabase, 'user-dec', [dec8Prep1.id])).data;
    expect(dec7Subs.map((s) => s.title)).toEqual(['DSA and Python practice']);
    expect(dec8Subs.map((s) => s.title)).toEqual(['SQL and DBMS']);

    // Completing study subtask does NOT auto-complete parent
    await toggleTaskSubActivityCompletion(supabase, 'user-dec', sub7.subActivity!.id, true);
    expect(db.tasks.find((t) => t.id === dec7Prep1.id)?.status).toBe('Not Started');

    // Manual parent completion works and writes completion record
    await toggleManualTaskCompletion(supabase, 'user-dec', dec7Prep1, true);
    expect(db.tasks.find((t) => t.id === dec7Prep1.id)?.status).toBe('Completed');
    expect(db.task_completion_records).toHaveLength(1);

    // Future dates (Dec 8..31 relative to Dec 7 12:30 IST) are NOT counted as Missed
    const now = new Date('2026-12-07T07:00:00Z'); // 12:30 IST
    const monthly = computeMonthlyAnalytics(newRoutineTasks, '2026-12-07', now, 'Asia/Kolkata');
    for (const cell of monthly.heatmap) {
      if (cell.date > '2026-12-07') {
        expect(cell.missedCount).toBe(0);
        expect(cell.pendingCount).toBeGreaterThan(0);
      }
    }
  });
});
