import { describe, expect, it } from 'vitest';
import {
  computeEndTimeFromDuration,
  determineCurrentOrNextTask,
  doTasksOverlap,
  findConflictingTasks,
  formatClockInTimezone,
  formatTimeDisplay,
  generateRecurrenceDates,
  generateRoutineDatesForActivity,
  getCountdownDays,
  getDateStringInTimezone,
  getDisplayTaskStatus,
  getMinutesInTimezone,
  getTaskDurationMinutes,
  validateTaskTimeRange,
} from '@/lib/scheduling';
import type { Task } from '@/types/database';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    user_id: 'u1',
    title: 'Sample Task',
    description: null,
    task_date: '2026-12-04',
    start_time: '09:00',
    end_time: '10:00',
    crosses_midnight: false,
    category: 'Learning',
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

describe('scheduling, manual completion & routine date generation', () => {
  it('computes duration and end time from duration including midnight rollover', () => {
    expect(getTaskDurationMinutes('09:00', '10:30', false)).toBe(90);
    expect(getTaskDurationMinutes('23:00', '01:30', true)).toBe(150);

    expect(computeEndTimeFromDuration('06:00', 60)).toEqual({
      endTime: '07:00',
      crossesMidnight: false,
    });
    expect(computeEndTimeFromDuration('23:30', 60)).toEqual({
      endTime: '00:30',
      crossesMidnight: true,
    });
  });

  it('never auto-completes tasks after scheduled end time; marks unchecked overdue tasks as Missed', () => {
    const task = makeTask({
      task_date: '2026-12-04',
      start_time: '06:00',
      end_time: '07:00',
      status: 'Not Started',
    });

    const beforeEnd = new Date('2026-12-04T06:30:00Z');
    expect(getDisplayTaskStatus(task, beforeEnd, 'UTC')).toBe('Pending');

    const afterEnd = new Date('2026-12-04T12:00:00Z');
    expect(getDisplayTaskStatus(task, afterEnd, 'UTC')).toBe('Missed');

    const completedTask = makeTask({
      task_date: '2026-12-04',
      start_time: '06:00',
      end_time: '07:00',
      status: 'Completed',
    });
    expect(getDisplayTaskStatus(completedTask, afterEnd, 'UTC')).toBe('Completed');
  });

  it('validates task time ranges properly', () => {
    expect(validateTaskTimeRange('09:00', '10:00', false).valid).toBe(true);
    expect(validateTaskTimeRange('10:00', '09:00', false).valid).toBe(false);
    expect(validateTaskTimeRange('23:00', '01:00', true).valid).toBe(true);
    expect(validateTaskTimeRange('22:00', '23:00', true).valid).toBe(false);
  });

  it('detects overlapping tasks including cross-midnight and ignores back-to-back', () => {
    const a = { task_date: '2026-12-04', start_time: '09:00', end_time: '10:00', crosses_midnight: false };
    const b = { task_date: '2026-12-04', start_time: '10:00', end_time: '11:00', crosses_midnight: false };
    const c = { task_date: '2026-12-04', start_time: '09:30', end_time: '10:30', crosses_midnight: false };
    expect(doTasksOverlap(a, b)).toBe(false);
    expect(doTasksOverlap(a, c)).toBe(true);

    const lateNight = {
      task_date: '2026-12-04',
      start_time: '23:00',
      end_time: '01:00',
      crosses_midnight: true,
    };
    const earlyNextMorning = {
      task_date: '2026-12-05',
      start_time: '00:30',
      end_time: '02:00',
      crosses_midnight: false,
    };
    expect(doTasksOverlap(lateNight, earlyNextMorning)).toBe(true);
  });

  it('ignores missed or rescheduled tasks when checking conflicts', () => {
    const existing = [
      makeTask({ id: 't1', status: 'Missed' }),
      makeTask({ id: 't2', is_rescheduled: true }),
      makeTask({ id: 't3', status: 'Not Started', start_time: '11:00', end_time: '12:00' }),
    ];
    const conflicts = findConflictingTasks(
      { task_date: '2026-12-04', start_time: '09:15', end_time: '09:45', crosses_midnight: false },
      existing
    );
    expect(conflicts).toHaveLength(0);

    const conflicts2 = findConflictingTasks(
      { task_date: '2026-12-04', start_time: '11:30', end_time: '12:30', crosses_midnight: false },
      existing
    );
    expect(conflicts2.map((t) => t.id)).toEqual(['t3']);
  });

  it('generates monthly routine dates accurately for daily, weekdays, and custom days', () => {
    // 2026-12-01 (Tue) through 2026-12-31 (Thu) = 31 days
    const dailyMonth = generateRoutineDatesForActivity(
      '2026-12-01',
      '2026-12-31',
      'daily',
      [0, 1, 2, 3, 4, 5, 6]
    );
    expect(dailyMonth).toHaveLength(31);

    // Weekdays only in 2026-12-01..2026-12-07 (Tue..Mon) => Tue, Wed, Thu, Fri, Mon = 5
    const weekdays = generateRoutineDatesForActivity(
      '2026-12-01',
      '2026-12-07',
      'weekdays',
      [1, 2, 3, 4, 5]
    );
    expect(weekdays).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-07',
    ]);

    // Custom Mon(1), Wed(3), Fri(5) in 2026-12-01..2026-12-07
    const custom = generateRoutineDatesForActivity(
      '2026-12-01',
      '2026-12-07',
      'custom',
      [1, 3, 5]
    );
    expect(custom).toEqual(['2026-12-02', '2026-12-04', '2026-12-07']);
  });

  it('generates recurrence dates without duplicates', () => {
    const daily = generateRecurrenceDates('2026-12-04', 'daily', 5);
    expect(daily).toEqual([
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
    ]);
  });

  it('determines active vs upcoming task and formats 12h/24h time', () => {
    const tasks = [
      makeTask({ id: 't1', start_time: '09:00', end_time: '10:00', status: 'Completed' }),
      makeTask({ id: 't2', start_time: '14:00', end_time: '15:30', status: 'Not Started' }),
      makeTask({ id: 't3', start_time: '17:00', end_time: '18:00', status: 'Not Started' }),
    ];

    const duringT2 = new Date(2026, 11, 4, 14, 30, 0);
    const resActive = determineCurrentOrNextTask(tasks, duringT2);
    expect(resActive.mode).toBe('active');
    expect(resActive.currentTask?.id).toBe('t2');
    expect(resActive.nextTask?.id).toBe('t3');

    expect(formatTimeDisplay('00:05', '12h')).toBe('12:05 AM');
    expect(formatTimeDisplay('14:30', '12h')).toBe('2:30 PM');
    expect(formatTimeDisplay('14:30', '24h')).toBe('14:30');
    expect(getCountdownDays('2027-02-04', '2026-12-04')).toBe(62);
  });

  it('handles UTC vs Asia/Kolkata timezone boundaries accurately', () => {
    const utcMoment = new Date('2026-12-04T20:00:00Z');
    expect(getDateStringInTimezone(utcMoment, 'UTC')).toBe('2026-12-04');
    expect(getDateStringInTimezone(utcMoment, 'Asia/Kolkata')).toBe('2026-12-05');
    expect(getMinutesInTimezone(utcMoment, 'Asia/Kolkata')).toBe(90);

    const clock24 = formatClockInTimezone(utcMoment, '24h', 'Asia/Kolkata');
    expect(clock24).toContain('01:30');

    const tasks = [
      makeTask({
        id: 'ist-early',
        task_date: '2026-12-05',
        start_time: '01:00',
        end_time: '02:00',
        status: 'Not Started',
      }),
    ];
    const activeInIst = determineCurrentOrNextTask(tasks, utcMoment, 'Asia/Kolkata');
    expect(activeInIst.mode).toBe('active');
    expect(activeInIst.currentTask?.id).toBe('ist-early');
  });
});
