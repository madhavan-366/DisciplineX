import { describe, expect, it } from 'vitest';
import {
  computeDailyProductivity,
  computeHabitStats,
  computeMonthlyAnalytics,
  computeWeeklyAnalytics,
  generateProductivityCsv,
} from '@/lib/analytics';
import type { Habit, HabitCompletion, Task } from '@/types/database';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    user_id: 'u1',
    title: 'Task',
    description: null,
    task_date: '2026-12-04',
    start_time: '09:00',
    end_time: '10:00',
    crosses_midnight: false,
    category: 'Learning',
    priority: 'Medium',
    status: 'Completed',
    reminder_minutes: null,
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

describe('analytics, manual completion accounting & habit calculations', () => {
  it('counts only manually completed tasks and derives Missed for overdue unchecked tasks', () => {
    const now = new Date('2026-12-04T12:00:00Z');
    const tasks: Task[] = [
      makeTask({
        id: '1',
        status: 'Completed',
        start_time: '06:00',
        end_time: '08:00',
        category: 'Health & Fitness',
      }),
      makeTask({
        id: '2',
        status: 'Not Started',
        start_time: '09:00',
        end_time: '10:00',
        category: 'Reading',
      }),
      makeTask({
        id: '3',
        status: 'Not Started',
        start_time: '14:00',
        end_time: '15:00',
        category: 'Learning',
      }),
      makeTask({ id: '4', status: 'Not Started', is_rescheduled: true }),
    ];

    const stats = computeDailyProductivity(tasks, now, 'UTC');
    expect(stats.totalPlanned).toBe(3);
    expect(stats.completedCount).toBe(1);
    expect(stats.missedCount).toBe(1); // #2 ended at 10:00 < 12:00 and remains unchecked
    expect(stats.pendingCount).toBe(1); // #3 starts at 14:00
    expect(stats.completionPercentage).toBe(33);
    expect(stats.plannedMinutes).toBe(240);
    expect(stats.completedPlannedMinutes).toBe(120);
    expect(stats.mostProductiveCategory).toBe('Health & Fitness');
    expect(stats.categoryStats.find((c) => c.category === 'Reading')?.missedCount).toBe(1);
  });

  it('computes weekly and monthly analytics from real records', () => {
    const now = new Date('2026-12-04T18:00:00Z');
    const tasks: Task[] = [
      makeTask({ id: '1', task_date: '2026-12-01', status: 'Completed', category: 'Learning' }),
      makeTask({ id: '2', task_date: '2026-12-02', status: 'Not Started', start_time: '08:00', end_time: '09:00', category: 'Work' }),
      makeTask({ id: '3', task_date: '2026-12-03', status: 'Not Started', start_time: '08:00', end_time: '09:00', category: 'Work' }),
    ];
    const weekly = computeWeeklyAnalytics(tasks, '2026-12-04', now, 'UTC');
    expect(weekly.days).toHaveLength(7);
    expect(weekly.totalCompleted).toBe(1);
    expect(weekly.totalMissed).toBe(2);
    expect(weekly.mostFrequentlyMissedCategory).toBe('Work');
    expect(weekly.averageCompletionRate).toBe(33);

    const monthly = computeMonthlyAnalytics(tasks, '2026-12-04', now, 'UTC');
    expect(monthly.monthlyCompletionRate).toBe(33);
    expect(monthly.mostProductiveDays[0]).toEqual({
      date: '2026-12-01',
      completedCount: 1,
      completionRate: 100,
    });
  });

  it('computes habit streaks without punishing unscheduled days', () => {
    const habit: Habit = {
      id: 'h1',
      user_id: 'u1',
      name: 'Morning Exercise',
      description: null,
      scheduled_days: [1, 3, 5],
      target_per_week: 3,
      is_archived: false,
      created_at: '',
      updated_at: '',
    };
    const completions: HabitCompletion[] = [
      { id: 'c1', user_id: 'u1', habit_id: 'h1', completed_date: '2026-12-04', notes: null, created_at: '', updated_at: '' },
      { id: 'c2', user_id: 'u1', habit_id: 'h1', completed_date: '2026-12-02', notes: null, created_at: '', updated_at: '' },
      { id: 'c3', user_id: 'u1', habit_id: 'h1', completed_date: '2026-11-30', notes: null, created_at: '', updated_at: '' },
    ];
    const stats = computeHabitStats(habit, completions, '2026-12-04');
    expect(stats.currentStreak).toBe(3);
    expect(stats.weeklyConsistencyPercent).toBe(100);
    expect(stats.completedToday).toBe(true);
  });

  it('exports valid escaped CSV and neutralizes spreadsheet formula injection', () => {
    const csv = generateProductivityCsv({
      tasks: [
        makeTask({ title: 'Read "Atomic Habits", Ch 1', category: 'Reading' }),
        makeTask({ id: 't2', title: '=CMD("calc")', category: 'Personal' }),
      ],
      reflections: [],
    });
    expect(csv).toContain('"Read ""Atomic Habits"", Ch 1"');
    expect(csv).toContain('"\'=CMD(""calc"")"');
  });

  it('handles empty datasets gracefully', () => {
    const emptyDaily = computeDailyProductivity([]);
    expect(emptyDaily.completionPercentage).toBe(0);
    expect(emptyDaily.mostProductiveCategory).toBeNull();

    const emptyWeekly = computeWeeklyAnalytics([], '2026-12-04');
    expect(emptyWeekly.averageCompletionRate).toBe(0);
    expect(emptyWeekly.mostProductiveDay).toBeNull();

    const emptyMonthly = computeMonthlyAnalytics([], '2026-12-04');
    expect(emptyMonthly.monthlyCompletionRate).toBe(0);
  });
});
