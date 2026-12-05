import { describe, expect, it } from 'vitest';
import { buildPendingReminderNotifications } from '@/lib/notifications';
import type { Task, UserSettings } from '@/types/database';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    user_id: 'u1',
    title: 'Morning Exercise',
    description: null,
    task_date: '2026-12-05',
    start_time: '09:00',
    end_time: '10:00',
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
    created_at: '',
    updated_at: '',
    ...overrides,
  };
}

const baseSettings: UserSettings = {
  user_id: 'u1',
  theme: 'system',
  time_format: '12h',
  timezone: 'UTC',
  default_reminder_minutes: 10,
  browser_notifications_enabled: true,
  daily_planning_reminder_time: null,
  evening_review_reminder_time: null,
  daily_working_hours: 8,
  created_at: '',
  updated_at: '',
};

describe('notification reminder evaluation & deduplication', () => {
  it('generates upcoming reminder within window and respects explicit No reminder (null)', () => {
    const now = new Date('2026-12-05T08:52:00Z');
    const tasks = [
      makeTask({ id: 'with-rem', title: 'With Reminder', reminder_minutes: 10 }),
      makeTask({ id: 'no-rem', title: 'No Reminder', reminder_minutes: null }),
    ];

    const notes = buildPendingReminderNotifications({
      userId: 'u1',
      tasks,
      settings: baseSettings,
      now,
    });

    expect(notes).toHaveLength(1);
    expect(notes[0].task_id).toBe('with-rem');
    expect(notes[0].type).toBe('upcoming');
    expect(notes[0].dedup_key).toBe('upcoming:with-rem:2026-12-05');
  });

  it('detects overdue for Not Started, In Progress, and cross-midnight tasks while skipping Completed', () => {
    const now = new Date('2026-12-05T10:15:00Z');
    const tasks = [
      makeTask({ id: 't-ns', status: 'Not Started', start_time: '09:00', end_time: '10:00' }),
      makeTask({ id: 't-ip', status: 'In Progress', start_time: '08:00', end_time: '09:30' }),
      makeTask({ id: 't-done', status: 'Completed', start_time: '07:00', end_time: '08:00' }),
      makeTask({
        id: 't-mid',
        task_date: '2026-12-04',
        start_time: '23:00',
        end_time: '02:00',
        crosses_midnight: true,
        status: 'Not Started',
      }),
    ];

    const notes = buildPendingReminderNotifications({
      userId: 'u1',
      tasks,
      settings: baseSettings,
      now,
    });

    const overdueIds = notes.filter((n) => n.type === 'overdue').map((n) => n.task_id);
    expect(overdueIds).toEqual(['t-ns', 't-ip', 't-mid']);
  });

  it('respects configured timezone and planning/evening reminder windows', () => {
    // 02:35 UTC = 08:05 Asia/Kolkata
    const now = new Date('2026-12-05T02:35:00Z');
    const istSettings: UserSettings = {
      ...baseSettings,
      timezone: 'Asia/Kolkata',
      daily_planning_reminder_time: '08:00',
      evening_review_reminder_time: '21:00',
    };
    const tasks = [
      makeTask({
        id: 'ist-task',
        task_date: '2026-12-05',
        start_time: '08:15',
        end_time: '09:00',
        reminder_minutes: 15,
      }),
    ];

    const notes = buildPendingReminderNotifications({
      userId: 'u1',
      tasks,
      settings: istSettings,
      now,
    });

    expect(notes.map((n) => n.type)).toEqual(['upcoming', 'planning']);
  });
});
