import { describe, expect, it, vi } from 'vitest';
import {
  completeTaskWithRecord,
  createTasksWithRecurrence,
  deleteTaskById,
  markTaskMissedWithRecord,
  pauseTaskTimer,
  rescheduleTaskPreservingHistory,
  startTaskTimer,
  toggleManualTaskCompletion,
  updateExistingTask,
} from '@/lib/supabase/tasks';
import {
  buildRoutineGeneratedTaskRows,
  createRoutineAndGenerateTasks,
  updateRoutineAndApplyFutureTasks,
} from '@/lib/supabase/routines';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RoutineActivity, Task } from '@/types/database';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    user_id: 'user-a',
    title: 'Morning Exercise',
    description: '30 min run',
    task_date: '2026-12-04',
    start_time: '06:00',
    end_time: '07:00',
    crosses_midnight: false,
    category: 'Health & Fitness',
    priority: 'High',
    status: 'Not Started',
    reminder_minutes: 10,
    recurrence_rule: 'none',
    recurrence_group_id: null,
    routine_id: null,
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
    created_at: '2026-12-04T00:00:00Z',
    updated_at: '2026-12-04T00:00:00Z',
    ...overrides,
  };
}

/**
 * Mock Supabase query builder to unit-test DB call arguments, user_id scoping,
 * manual completion undo, and routine generation/future-update filters.
 * Does NOT test a live Supabase instance.
 */
function createMockSupabase(returnData: unknown = makeTask()) {
  const calls: Array<{
    table: string;
    op: string;
    payload?: unknown;
    filters: Array<[string, string, unknown]>;
    options?: unknown;
  }> = [];

  const mockClient = {
    from: vi.fn((table: string) => {
      const entry: {
        table: string;
        op: string;
        payload?: unknown;
        filters: Array<[string, string, unknown]>;
        options?: unknown;
      } = {
        table,
        op: '',
        filters: [],
      };
      calls.push(entry);

      const builder: Record<string, unknown> = {
        insert: vi.fn((payload: unknown) => {
          entry.op = 'insert';
          entry.payload = payload;
          return builder;
        }),
        upsert: vi.fn((payload: unknown, options?: unknown) => {
          entry.op = 'upsert';
          entry.payload = payload;
          entry.options = options;
          return builder;
        }),
        update: vi.fn((payload: unknown) => {
          entry.op = 'update';
          entry.payload = payload;
          return builder;
        }),
        delete: vi.fn(() => {
          entry.op = 'delete';
          return builder;
        }),
        eq: vi.fn((col: string, val: unknown) => {
          entry.filters.push(['eq', col, val]);
          return builder;
        }),
        neq: vi.fn((col: string, val: unknown) => {
          entry.filters.push(['neq', col, val]);
          return builder;
        }),
        gte: vi.fn((col: string, val: unknown) => {
          entry.filters.push(['gte', col, val]);
          return builder;
        }),
        in: vi.fn((col: string, val: unknown) => {
          entry.filters.push(['in', col, val]);
          return builder;
        }),
        not: vi.fn((col: string, op: string, val?: unknown) => {
          entry.filters.push(['not', `${col}:${op}`, val]);
          return builder;
        }),
        order: vi.fn(() => builder),
        select: vi.fn(() => builder),
        single: vi.fn(async () => {
          if (table === 'routines') {
            return {
              data: {
                id: 'routine-1',
                user_id: 'user-a',
                name: 'December Routine',
                start_date: '2026-12-01',
                end_date: '2026-12-07',
                is_active: true,
              },
              error: null,
            };
          }
          return { data: Array.isArray(returnData) ? returnData[0] : returnData, error: null };
        }),
        then: (resolve: (val: { data: unknown; error: null }) => void) =>
          Promise.resolve({
            data: Array.isArray(returnData) ? returnData : [returnData],
            error: null,
          }).then(resolve),
      };

      return builder;
    }),
  };

  return { supabase: mockClient as unknown as SupabaseClient, calls };
}

describe('task CRUD, manual completion undo, routines & authorization scoping (mocked)', () => {
  it('creates single task as Not Started (Pending) scoped to userId', async () => {
    const { supabase, calls } = createMockSupabase();
    const res = await createTasksWithRecurrence(supabase, 'user-a', {
      title: 'Evening Reading',
      task_date: '2026-12-04',
      start_time: '20:00',
      end_time: '20:30',
      crosses_midnight: false,
      category: 'Reading',
      priority: 'Medium',
      reminder_minutes: 10,
      recurrence_rule: 'none',
    });

    expect(res.error).toBeNull();
    expect(calls[0].table).toBe('tasks');
    expect((calls[0].payload as Record<string, unknown>).user_id).toBe('user-a');
    expect((calls[0].payload as Record<string, unknown>).status).toBe('Not Started');
  });

  it('manually completes and undoes completion while preserving completion history', async () => {
    const { supabase, calls } = createMockSupabase();
    const pendingTask = makeTask({ status: 'Not Started' });

    await toggleManualTaskCompletion(supabase, 'user-a', pendingTask, true);
    expect((calls[0].payload as Record<string, unknown>).status).toBe('Completed');
    expect(calls[1].table).toBe('task_completion_records');
    expect((calls[1].payload as Record<string, unknown>).status).toBe('Completed');

    const completedTask = makeTask({ status: 'Completed' });
    await toggleManualTaskCompletion(supabase, 'user-a', completedTask, false);
    // Undoing completion updates task back to Not Started without deleting task_completion_records
    expect((calls[2].payload as Record<string, unknown>).status).toBe('Not Started');
    expect((calls[2].payload as Record<string, unknown>).completed_at).toBeNull();
    expect(calls.filter((c) => c.table === 'task_completion_records' && c.op === 'delete')).toHaveLength(0);
  });

  it('marks individual routine task edits as exceptions so other routine dates stay intact', async () => {
    const { supabase, calls } = createMockSupabase();
    await updateExistingTask(
      supabase,
      'user-a',
      'task-1',
      {
        title: 'Custom Reading Time',
        task_date: '2026-12-04',
        start_time: '21:00',
        end_time: '21:30',
        crosses_midnight: false,
        category: 'Reading',
        priority: 'Medium',
        reminder_minutes: 10,
        recurrence_rule: 'none',
      },
      true
    );

    expect(calls[0].filters).toContainEqual(['eq', 'id', 'task-1']);
    expect(calls[0].filters).toContainEqual(['eq', 'user_id', 'user-a']);
    expect((calls[0].payload as Record<string, unknown>).is_routine_exception).toBe(true);

    await deleteTaskById(supabase, 'user-a', 'task-1');
    expect(calls[1].op).toBe('delete');
    expect(calls[1].filters).toContainEqual(['eq', 'user_id', 'user-a']);
  });

  it('builds one-month routine tasks idempotently and applies routine edits only to future uncompleted tasks', async () => {
    const activities: RoutineActivity[] = [
      {
        id: 'act-1',
        user_id: 'user-a',
        routine_id: 'routine-1',
        title: 'Exercise',
        description: null,
        category: 'Health & Fitness',
        priority: 'High',
        start_time: '06:00',
        end_time: '07:00',
        crosses_midnight: false,
        repeat_pattern: 'daily',
        repeat_days: [0, 1, 2, 3, 4, 5, 6],
        sort_order: 1,
        created_at: '',
        updated_at: '',
      },
      {
        id: 'act-2',
        user_id: 'user-a',
        routine_id: 'routine-1',
        title: 'Learning',
        description: null,
        category: 'Learning',
        priority: 'High',
        start_time: '09:00',
        end_time: '10:00',
        crosses_midnight: false,
        repeat_pattern: 'weekdays',
        repeat_days: [1, 2, 3, 4, 5],
        sort_order: 2,
        created_at: '',
        updated_at: '',
      },
    ];

    const generated = buildRoutineGeneratedTaskRows({
      userId: 'user-a',
      routineId: 'routine-1',
      activities,
      startDate: '2026-12-01',
      endDate: '2026-12-07',
    });
    // 7 days of Exercise + 5 weekdays of Learning = 12 tasks, all starting Not Started
    expect(generated).toHaveLength(12);
    expect(generated.every((r) => r.status === 'Not Started' && !r.is_routine_exception)).toBe(
      true
    );

    const { supabase, calls } = createMockSupabase([activities[0]]);
    await createRoutineAndGenerateTasks(supabase, 'user-a', {
      name: 'December Routine',
      start_date: '2026-12-01',
      end_date: '2026-12-07',
      activities: [
        {
          title: 'Exercise',
          category: 'Health & Fitness',
          priority: 'High',
          start_time: '06:00',
          end_time: '07:00',
          crosses_midnight: false,
          repeat_pattern: 'daily',
          repeat_days: [0, 1, 2, 3, 4, 5, 6],
        },
      ],
    });
    const upsertCall = calls.find((c) => c.table === 'tasks' && c.op === 'upsert');
    expect(upsertCall?.options).toEqual({
      onConflict: 'user_id,routine_activity_id,task_date',
      ignoreDuplicates: true,
    });

    const { supabase: sb2, calls: calls2 } = createMockSupabase([activities[0]]);
    await updateRoutineAndApplyFutureTasks(
      sb2,
      'user-a',
      'routine-1',
      {
        name: 'Updated Routine',
        start_date: '2026-12-01',
        end_date: '2026-12-07',
        activities: [
          {
            title: 'Exercise',
            category: 'Health & Fitness',
            priority: 'High',
            start_time: '06:30',
            end_time: '07:30',
            crosses_midnight: false,
            repeat_pattern: 'daily',
            repeat_days: [0, 1, 2, 3, 4, 5, 6],
          },
        ],
      },
      '2026-12-04'
    );
    const futureDelete = calls2.find((c) => c.table === 'tasks' && c.op === 'delete');
    expect(futureDelete?.filters).toContainEqual(['gte', 'task_date', '2026-12-04']);
    expect(futureDelete?.filters).toContainEqual(['neq', 'status', 'Completed']);
    expect(futureDelete?.filters).toContainEqual(['eq', 'is_routine_exception', false]);
  });

  it('handles timers, missed reasons, and history-preserving reschedules', async () => {
    const { supabase, calls } = createMockSupabase();
    const task = makeTask();

    await startTaskTimer(supabase, 'user-a', task);
    expect((calls[0].payload as Record<string, unknown>).status).toBe('In Progress');

    const startedTask = makeTask({
      status: 'In Progress',
      timer_started_at: new Date(Date.now() - 120_000).toISOString(),
      accumulated_seconds: 60,
    });
    await pauseTaskTimer(supabase, 'user-a', startedTask);
    expect((calls[1].payload as Record<string, unknown>).timer_started_at).toBeNull();

    await completeTaskWithRecord(supabase, 'user-a', startedTask, 'Finished');
    expect((calls[2].payload as Record<string, unknown>).status).toBe('Completed');

    await markTaskMissedWithRecord(supabase, 'user-a', task, 'Unexpected work interruption');
    expect((calls[4].payload as Record<string, unknown>).status).toBe('Missed');

    await rescheduleTaskPreservingHistory(supabase, 'user-a', task, {
      newDate: '2026-12-05',
      newStartTime: '18:00',
      newEndTime: '19:00',
      crossesMidnight: false,
    });
    expect((calls[6].payload as Record<string, unknown>).is_rescheduled).toBe(true);
    expect((calls[8].payload as Record<string, unknown>).rescheduled_from_id).toBe('task-1');
  });

  it('returns actionable migration message if tasks_category_check (23514) rejects a new category', async () => {
    const failingClient = {
      from: vi.fn(() => ({
        insert: vi.fn(() => ({
          select: vi.fn(async () => ({
            data: null,
            error: {
              code: '23514',
              message: 'new row for relation "tasks" violates check constraint "tasks_category_check"',
            },
          })),
        })),
      })),
    } as unknown as SupabaseClient;

    const res = await createTasksWithRecurrence(failingClient, 'user-a', {
      title: 'Deep Learning',
      task_date: '2026-12-04',
      start_time: '09:00',
      end_time: '10:00',
      crosses_midnight: false,
      category: 'Learning',
      priority: 'Medium',
      reminder_minutes: 10,
      recurrence_rule: 'none',
    });

    expect(res.error).toContain('Database migration 000003 is required');
  });
});
