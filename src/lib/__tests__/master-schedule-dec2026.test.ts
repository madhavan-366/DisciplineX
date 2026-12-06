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
} from '@/lib/master-schedule-dec2026';
import { fetchSubActivitiesForTasks, addTaskSubActivity, toggleTaskSubActivityCompletion } from '@/lib/supabase/sub-activities';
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

describe('December 2026 Daily Master Schedule', () => {
  it('defines all 14 daily master activities with exact times, weekday workouts, and weekly treatments', () => {
    const input = buildDecember2026RoutineInput();
    expect(input.name).toBe(DECEMBER_2026_ROUTINE_NAME);
    expect(input.start_date).toBe(DECEMBER_2026_START_DATE);
    expect(input.end_date).toBe(DECEMBER_2026_END_DATE);
    expect(input.activities).toHaveLength(14 * 7);

    // Check Monday (1) & Thursday (4) Upper Body
    for (const dow of [1, 4]) {
      const day = buildDecember2026DayActivities(dow);
      expect(day).toHaveLength(14);
      const workout = day.find((a) => a.start_time === '07:10')!;
      expect(workout.title).toContain('Upper Body & Arm Bulk');
      expect(workout.sub_activities?.map((s) => s.title)).toEqual([
        'Close-Grip Dumbbell Floor Press – 3 × 10–12',
        'Bent-Over Dumbbell Rows – 3 × 12',
        'Lying Dumbbell Skull Crushers – 4 × 10–12',
        'Alternating Dumbbell Bicep Curls – 4 × 10–12 per arm',
        'Dumbbell Hammer Curls – 3 × 12',
        'Seated Concentration Curls – 3 × 10–12 per arm',
      ]);
      const evening = day.find((a) => a.start_time === '17:15')!;
      expect(evening.sub_activities?.some((s) => s.title.includes('Besan + curd + turmeric face mask'))).toBe(true);
    }

    // Check Tuesday (2) & Friday (5) Legs, Shoulders & Core
    for (const dow of [2, 5]) {
      const day = buildDecember2026DayActivities(dow);
      const workout = day.find((a) => a.start_time === '07:10')!;
      expect(workout.title).toContain('Legs, Shoulders & Core');
      expect(workout.sub_activities).toHaveLength(6);
      const evening = day.find((a) => a.start_time === '17:15')!;
      expect(evening.sub_activities).toHaveLength(1);
    }

    // Check Wednesday (3) & Saturday (6) Cardio & Conditioning + Scalp Massage
    for (const dow of [3, 6]) {
      const day = buildDecember2026DayActivities(dow);
      const workout = day.find((a) => a.start_time === '07:10')!;
      expect(workout.title).toContain('Cardio & Conditioning');
      expect(workout.sub_activities).toHaveLength(6);
      const evening = day.find((a) => a.start_time === '17:15')!;
      expect(evening.sub_activities?.some((s) => s.title.includes('Curry leaf + coconut oil scalp massage'))).toBe(true);
    }

    // Check Thursday (4) & Sunday (0) following morning shower includes mild shampoo
    for (const dow of [4, 0]) {
      const day = buildDecember2026DayActivities(dow);
      const shower = day.find((a) => a.start_time === '08:00')!;
      expect(shower.description?.toLowerCase()).toContain('mild shampoo');
      expect(shower.sub_activities?.some((s) => s.title.toLowerCase().includes('mild shampoo'))).toBe(true);
    }

    // Check Sunday (0) Full Rest & Meal Prep
    const sun = buildDecember2026DayActivities(0);
    const sunWorkout = sun.find((a) => a.start_time === '07:10')!;
    expect(sunWorkout.title).toContain('Full Rest & Meal Prep');
    expect(sunWorkout.sub_activities).toHaveLength(3);

    // Check Sleep crosses midnight (22:30 -> 06:30)
    const sleep = sun.find((a) => a.title === 'Sleep')!;
    expect(sleep.start_time).toBe('22:30');
    expect(sleep.end_time).toBe('06:30');
    expect(sleep.crosses_midnight).toBe(true);
  });

  it('generates all 31 December 2026 dates idempotently, supports independent study customization, and never counts future dates as missed', async () => {
    const { supabase, db } = createMockSupabase('user-dec');

    const first = await ensureDecember2026MasterRoutine(supabase, 'user-dec');
    expect(first.error).toBeNull();
    expect(first.created).toBe(true);
    expect(first.generatedCount).toBe(434); // 31 * 14
    expect(db.tasks).toHaveLength(434);
    expect(db.task_sub_activities).toHaveLength(294);

    // Running again creates 0 duplicates
    const second = await ensureDecember2026MasterRoutine(supabase, 'user-dec');
    expect(second.error).toBeNull();
    expect(second.created).toBe(false);
    expect(second.generatedCount).toBe(0);
    expect(db.tasks).toHaveLength(434);
    expect(db.task_sub_activities).toHaveLength(294);

    // Verify Dec 7 (Mon) has Upper Body and Dec 8 (Tue) has Legs, Shoulders & Core
    const dec7Workout = db.tasks.find(
      (t) => t.task_date === '2026-12-07' && t.start_time === '07:10'
    )!;
    const dec8Workout = db.tasks.find(
      (t) => t.task_date === '2026-12-08' && t.start_time === '07:10'
    )!;
    expect(dec7Workout.title).toContain('Upper Body & Arm Bulk');
    expect(dec8Workout.title).toContain('Legs, Shoulders & Core');

    // Study customization differs between Dec 7 and Dec 8
    const dec7Prep1 = db.tasks.find(
      (t) => t.task_date === '2026-12-07' && t.title === 'Placement Prep Block 1'
    )!;
    const dec8Prep1 = db.tasks.find(
      (t) => t.task_date === '2026-12-08' && t.title === 'Placement Prep Block 1'
    )!;
    const sub7 = await addTaskSubActivity(
      supabase,
      'user-dec',
      dec7Prep1.id,
      { title: 'DSA problem solving', duration_minutes: 120 },
      1
    );
    await addTaskSubActivity(
      supabase,
      'user-dec',
      dec8Prep1.id,
      { title: 'SQL queries', duration_minutes: 90 },
      1
    );

    const dec7Subs = (await fetchSubActivitiesForTasks(supabase, 'user-dec', [dec7Prep1.id])).data;
    const dec8Subs = (await fetchSubActivitiesForTasks(supabase, 'user-dec', [dec8Prep1.id])).data;
    expect(dec7Subs.map((s) => s.title)).toEqual(['DSA problem solving']);
    expect(dec8Subs.map((s) => s.title)).toEqual(['SQL queries']);

    // Completing study subtask does NOT auto-complete parent Placement Prep Block 1
    await toggleTaskSubActivityCompletion(supabase, 'user-dec', sub7.subActivity!.id, true);
    expect(db.tasks.find((t) => t.id === dec7Prep1.id)?.status).toBe('Not Started');

    // Manual parent completion works and writes completion record
    await toggleManualTaskCompletion(supabase, 'user-dec', dec7Prep1, true);
    expect(db.tasks.find((t) => t.id === dec7Prep1.id)?.status).toBe('Completed');
    expect(db.task_completion_records).toHaveLength(1);

    // Future dates (Dec 7..31 relative to Dec 6 13:00 IST) are NOT counted as Missed
    const now = new Date('2026-12-06T07:30:00Z'); // 13:00 IST
    const monthly = computeMonthlyAnalytics(db.tasks, '2026-12-06', now, 'Asia/Kolkata');
    for (const cell of monthly.heatmap) {
      if (cell.date > '2026-12-06') {
        expect(cell.missedCount).toBe(0);
        expect(cell.pendingCount).toBeGreaterThan(0);
      }
    }
  });
});
