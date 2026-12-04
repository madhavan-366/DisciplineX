import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  format,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { getDisplayTaskStatus, getTaskDurationMinutes } from '@/lib/scheduling';
import type {
  DailyReflection,
  Habit,
  HabitCompletion,
  Task,
  TaskCategory,
} from '@/types/database';

export interface CategoryProductivityStat {
  category: TaskCategory;
  plannedCount: number;
  completedCount: number;
  pendingCount: number;
  missedCount: number;
  plannedMinutes: number;
  completedMinutes: number;
  completionRate: number;
}

export interface DailyProductivityStats {
  totalPlanned: number;
  completedCount: number;
  pendingCount: number;
  missedCount: number;
  completionPercentage: number;
  plannedMinutes: number;
  completedPlannedMinutes: number;
  actualTrackedSeconds: number;
  categoryMinutes: Array<{ category: TaskCategory; minutes: number; completedMinutes: number }>;
  categoryStats: CategoryProductivityStat[];
  mostProductiveCategory: TaskCategory | null;
}

export function computeDailyProductivity(
  tasks: Task[],
  now: Date = new Date(),
  timezone?: string | null
): DailyProductivityStats {
  const activeTasks = tasks.filter((t) => !t.is_rescheduled);
  const totalPlanned = activeTasks.length;

  let completedCount = 0;
  let pendingCount = 0;
  let missedCount = 0;
  let plannedMinutes = 0;
  let completedPlannedMinutes = 0;
  let actualTrackedSeconds = 0;

  const categoryMap = new Map<
    TaskCategory,
    {
      plannedCount: number;
      completedCount: number;
      pendingCount: number;
      missedCount: number;
      minutes: number;
      completedMinutes: number;
    }
  >();

  for (const task of activeTasks) {
    const displayStatus = getDisplayTaskStatus(task, now, timezone);
    const dur = getTaskDurationMinutes(task.start_time, task.end_time, task.crosses_midnight);
    plannedMinutes += dur;
    actualTrackedSeconds += task.accumulated_seconds ?? 0;

    const existing = categoryMap.get(task.category) ?? {
      plannedCount: 0,
      completedCount: 0,
      pendingCount: 0,
      missedCount: 0,
      minutes: 0,
      completedMinutes: 0,
    };

    existing.plannedCount += 1;
    existing.minutes += dur;

    if (displayStatus === 'Completed') {
      completedCount += 1;
      completedPlannedMinutes += dur;
      existing.completedCount += 1;
      existing.completedMinutes += dur;
    } else if (displayStatus === 'Missed') {
      missedCount += 1;
      existing.missedCount += 1;
    } else {
      pendingCount += 1;
      existing.pendingCount += 1;
    }

    categoryMap.set(task.category, existing);
  }

  const completionPercentage =
    totalPlanned === 0 ? 0 : Math.round((completedCount / totalPlanned) * 100);

  const categoryStats: CategoryProductivityStat[] = Array.from(categoryMap.entries())
    .map(([category, vals]) => ({
      category,
      plannedCount: vals.plannedCount,
      completedCount: vals.completedCount,
      pendingCount: vals.pendingCount,
      missedCount: vals.missedCount,
      plannedMinutes: vals.minutes,
      completedMinutes: vals.completedMinutes,
      completionRate:
        vals.plannedCount === 0
          ? 0
          : Math.round((vals.completedCount / vals.plannedCount) * 100),
    }))
    .sort((a, b) => b.plannedMinutes - a.plannedMinutes);

  const categoryMinutes = categoryStats.map((c) => ({
    category: c.category,
    minutes: c.plannedMinutes,
    completedMinutes: c.completedMinutes,
  }));

  const bestCat = categoryStats
    .filter((c) => c.completedCount > 0)
    .sort((a, b) => b.completedMinutes - a.completedMinutes || b.completedCount - a.completedCount)[0];

  return {
    totalPlanned,
    completedCount,
    pendingCount,
    missedCount,
    completionPercentage,
    plannedMinutes,
    completedPlannedMinutes,
    actualTrackedSeconds,
    categoryMinutes,
    categoryStats,
    mostProductiveCategory: bestCat ? bestCat.category : null,
  };
}

export interface WeeklyDayPoint {
  date: string;
  label: string;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  missedTasks: number;
  completionRate: number;
  plannedHours: number;
  completedHours: number;
}

export interface WeeklyAnalytics {
  days: WeeklyDayPoint[];
  averageCompletionRate: number;
  totalCompleted: number;
  totalPending: number;
  totalMissed: number;
  totalPlannedHours: number;
  totalProductiveHours: number;
  mostProductiveDay: string | null;
  mostFrequentlyMissedCategory: TaskCategory | null;
  categoryStats: CategoryProductivityStat[];
}

export function computeWeeklyAnalytics(
  tasks: Task[],
  referenceDateStr: string,
  now: Date = new Date(),
  timezone?: string | null
): WeeklyAnalytics {
  const refDate = parseISO(referenceDateStr);
  const weekStart = startOfWeek(refDate, { weekStartsOn: 1 });
  const days: WeeklyDayPoint[] = [];

  const missedCategoryCounts = new Map<TaskCategory, number>();
  const weekTasks: Task[] = [];

  let totalCompleted = 0;
  let totalPending = 0;
  let totalMissed = 0;
  let totalPlannedMinutes = 0;
  let totalCompletedMinutes = 0;

  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i);
    const dateStr = format(d, 'yyyy-MM-dd');
    const dayTasks = tasks.filter((t) => t.task_date === dateStr && !t.is_rescheduled);
    weekTasks.push(...dayTasks);

    const stats = computeDailyProductivity(dayTasks, now, timezone);

    for (const t of dayTasks) {
      if (getDisplayTaskStatus(t, now, timezone) === 'Missed') {
        missedCategoryCounts.set(t.category, (missedCategoryCounts.get(t.category) ?? 0) + 1);
      }
    }

    totalCompleted += stats.completedCount;
    totalPending += stats.pendingCount;
    totalMissed += stats.missedCount;
    totalPlannedMinutes += stats.plannedMinutes;

    const completedMins =
      stats.actualTrackedSeconds > 0
        ? Math.round(stats.actualTrackedSeconds / 60)
        : stats.completedPlannedMinutes;
    totalCompletedMinutes += completedMins;

    days.push({
      date: dateStr,
      label: format(d, 'EEE'),
      totalTasks: stats.totalPlanned,
      completedTasks: stats.completedCount,
      pendingTasks: stats.pendingCount,
      missedTasks: stats.missedCount,
      completionRate: stats.completionPercentage,
      plannedHours: Number((stats.plannedMinutes / 60).toFixed(2)),
      completedHours: Number((completedMins / 60).toFixed(2)),
    });
  }

  const totalTasksInWeek = totalCompleted + totalPending + totalMissed;
  const averageCompletionRate =
    totalTasksInWeek === 0 ? 0 : Math.round((totalCompleted / totalTasksInWeek) * 100);

  const bestDay = [...days]
    .filter((d) => d.completedTasks > 0 || d.completedHours > 0)
    .sort((a, b) => b.completedTasks - a.completedTasks || b.completedHours - a.completedHours)[0];

  const worstMissedCat = Array.from(missedCategoryCounts.entries()).sort((a, b) => b[1] - a[1])[0];
  const weekBreakdown = computeDailyProductivity(weekTasks, now, timezone);

  return {
    days,
    averageCompletionRate,
    totalCompleted,
    totalPending,
    totalMissed,
    totalPlannedHours: Number((totalPlannedMinutes / 60).toFixed(1)),
    totalProductiveHours: Number((totalCompletedMinutes / 60).toFixed(1)),
    mostProductiveDay: bestDay ? `${bestDay.label} (${bestDay.date})` : null,
    mostFrequentlyMissedCategory: worstMissedCat ? worstMissedCat[0] : null,
    categoryStats: weekBreakdown.categoryStats,
  };
}

export interface MonthlyHeatmapCell {
  date: string;
  dayOfMonth: number;
  completedCount: number;
  pendingCount: number;
  missedCount: number;
  totalCount: number;
  completionRate: number;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export interface MonthlyAnalytics {
  monthLabel: string;
  heatmap: MonthlyHeatmapCell[];
  consistencyScore: number;
  monthlyCompletionRate: number;
  totalCompleted: number;
  totalPending: number;
  totalMissed: number;
  totalTasks: number;
  totalPlannedHours: number;
  totalProductiveHours: number;
  activeDaysCount: number;
  mostProductiveDays: Array<{ date: string; completedCount: number; completionRate: number }>;
  categoryStats: CategoryProductivityStat[];
}

export function computeMonthlyAnalytics(
  tasks: Task[],
  referenceDateStr: string,
  now: Date = new Date(),
  timezone?: string | null
): MonthlyAnalytics {
  const refDate = parseISO(referenceDateStr);
  const monthStart = startOfMonth(refDate);
  const monthEnd = endOfMonth(refDate);
  const intervalDays = eachDayOfInterval({ start: monthStart, end: monthEnd });

  let totalCompleted = 0;
  let totalPending = 0;
  let totalMissed = 0;
  let totalTasks = 0;
  let totalPlannedMinutes = 0;
  let totalProductiveMinutes = 0;
  let activeDaysCount = 0;
  let highCompletionDays = 0;
  const monthTasks: Task[] = [];

  const heatmap: MonthlyHeatmapCell[] = intervalDays.map((d) => {
    const dateStr = format(d, 'yyyy-MM-dd');
    const dayTasks = tasks.filter((t) => t.task_date === dateStr && !t.is_rescheduled);
    monthTasks.push(...dayTasks);
    const stats = computeDailyProductivity(dayTasks, now, timezone);

    totalTasks += stats.totalPlanned;
    totalCompleted += stats.completedCount;
    totalPending += stats.pendingCount;
    totalMissed += stats.missedCount;
    totalPlannedMinutes += stats.plannedMinutes;

    const prodMins =
      stats.actualTrackedSeconds > 0
        ? Math.round(stats.actualTrackedSeconds / 60)
        : stats.completedPlannedMinutes;
    totalProductiveMinutes += prodMins;

    if (stats.totalPlanned > 0) {
      activeDaysCount++;
      if (stats.completionPercentage >= 70) {
        highCompletionDays++;
      }
    }

    let intensity: 0 | 1 | 2 | 3 | 4 = 0;
    if (stats.completedCount > 0) {
      if (stats.completionPercentage >= 90) intensity = 4;
      else if (stats.completionPercentage >= 65) intensity = 3;
      else if (stats.completionPercentage >= 35) intensity = 2;
      else intensity = 1;
    }

    return {
      date: dateStr,
      dayOfMonth: d.getDate(),
      completedCount: stats.completedCount,
      pendingCount: stats.pendingCount,
      missedCount: stats.missedCount,
      totalCount: stats.totalPlanned,
      completionRate: stats.completionPercentage,
      intensity,
    };
  });

  const consistencyScore =
    activeDaysCount === 0 ? 0 : Math.round((highCompletionDays / activeDaysCount) * 100);
  const monthlyCompletionRate =
    totalTasks === 0 ? 0 : Math.round((totalCompleted / totalTasks) * 100);

  const mostProductiveDays = heatmap
    .filter((c) => c.completedCount > 0)
    .sort((a, b) => b.completedCount - a.completedCount || b.completionRate - a.completionRate)
    .slice(0, 3)
    .map((c) => ({
      date: c.date,
      completedCount: c.completedCount,
      completionRate: c.completionRate,
    }));

  const monthBreakdown = computeDailyProductivity(monthTasks, now, timezone);

  return {
    monthLabel: format(refDate, 'MMMM yyyy'),
    heatmap,
    consistencyScore,
    monthlyCompletionRate,
    totalCompleted,
    totalPending,
    totalMissed,
    totalTasks,
    totalPlannedHours: Number((totalPlannedMinutes / 60).toFixed(1)),
    totalProductiveHours: Number((totalProductiveMinutes / 60).toFixed(1)),
    activeDaysCount,
    mostProductiveDays,
    categoryStats: monthBreakdown.categoryStats,
  };
}

export interface HabitStats {
  currentStreak: number;
  longestStreak: number;
  weeklyConsistencyPercent: number;
  completedThisWeek: number;
  scheduledThisWeek: number;
  completedToday: boolean;
}

/**
 * Computes habit streaks & weekly consistency strictly respecting habit.scheduled_days
 * so unscheduled days never break a streak or penalize consistency.
 */
export function computeHabitStats(
  habit: Habit,
  completions: HabitCompletion[],
  todayStr: string
): HabitStats {
  const completedSet = new Set(
    completions.filter((c) => c.habit_id === habit.id).map((c) => c.completed_date)
  );
  const scheduledSet = new Set(
    habit.scheduled_days.length > 0 ? habit.scheduled_days : [0, 1, 2, 3, 4, 5, 6]
  );

  const completedToday = completedSet.has(todayStr);
  const today = parseISO(todayStr);

  let currentStreak = 0;
  for (let offset = 0; offset < 365; offset++) {
    const d = addDays(today, -offset);
    const dateStr = format(d, 'yyyy-MM-dd');
    const dayOfWeek = d.getDay();

    if (!scheduledSet.has(dayOfWeek)) {
      if (completedSet.has(dateStr)) currentStreak++;
      continue;
    }

    if (completedSet.has(dateStr)) {
      currentStreak++;
    } else {
      if (offset === 0) continue;
      break;
    }
  }

  let longestStreak = 0;
  let running = 0;
  for (let offset = 364; offset >= 0; offset--) {
    const d = addDays(today, -offset);
    const dateStr = format(d, 'yyyy-MM-dd');
    const dayOfWeek = d.getDay();

    if (!scheduledSet.has(dayOfWeek)) {
      if (completedSet.has(dateStr)) {
        running++;
        longestStreak = Math.max(longestStreak, running);
      }
      continue;
    }

    if (completedSet.has(dateStr)) {
      running++;
      longestStreak = Math.max(longestStreak, running);
    } else {
      running = 0;
    }
  }

  const weekStart = startOfWeek(today, { weekStartsOn: 1 });
  let scheduledThisWeek = 0;
  let completedThisWeek = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i);
    const dateStr = format(d, 'yyyy-MM-dd');
    if (dateStr > todayStr) continue;
    if (scheduledSet.has(d.getDay())) {
      scheduledThisWeek++;
      if (completedSet.has(dateStr)) {
        completedThisWeek++;
      }
    } else if (completedSet.has(dateStr)) {
      completedThisWeek++;
    }
  }

  const weeklyConsistencyPercent =
    scheduledThisWeek === 0
      ? 100
      : Math.min(100, Math.round((completedThisWeek / scheduledThisWeek) * 100));

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    weeklyConsistencyPercent,
    completedThisWeek,
    scheduledThisWeek,
    completedToday,
  };
}

function escapeCsvField(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateProductivityCsv(params: {
  tasks: Task[];
  reflections: DailyReflection[];
}): string {
  const lines: string[] = [];

  lines.push(
    'SECTION,DATE,TITLE,CATEGORY_OR_RATING,START_TIME,END_TIME,PRIORITY,STATUS,TRACKED_MINUTES,NOTES_OR_REASON'
  );

  for (const t of params.tasks) {
    lines.push(
      [
        'TASK',
        t.task_date,
        t.title,
        t.category,
        t.start_time,
        t.end_time,
        t.priority,
        t.status,
        Math.round((t.accumulated_seconds ?? 0) / 60),
        t.missed_reason || t.completion_notes || t.description || '',
      ]
        .map(escapeCsvField)
        .join(',')
    );
  }

  for (const r of params.reflections) {
    lines.push(
      [
        'DAILY_REFLECTION',
        r.reflection_date,
        'End-of-Day Reflection',
        r.productivity_rating ? `${r.productivity_rating}/5` : '',
        '',
        '',
        '',
        'Saved',
        '',
        `Accomplished: ${r.accomplished} | Failed: ${r.failed_to_complete} | Time Wasted: ${r.time_wasted_reason} | Improve: ${r.improve_tomorrow}`,
      ]
        .map(escapeCsvField)
        .join(',')
    );
  }

  return lines.join('\n');
}
