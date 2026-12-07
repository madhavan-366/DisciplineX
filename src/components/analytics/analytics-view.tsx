'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTheme } from 'next-themes';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Calendar, Flame, TrendingUp } from 'lucide-react';
import {
  computeDailyProductivity,
  computeMonthlyAnalytics,
  computeWeeklyAnalytics,
} from '@/lib/analytics';
import { isInDecember2026RoutineWindow } from '@/lib/master-schedule-dec2026';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { CategoryBadge } from '@/components/tasks/task-status-badge';
import { cn } from '@/lib/utils';
import type { Task } from '@/types/database';

interface AnalyticsViewProps {
  tasks: Task[];
  initialDate: string;
  initialNowIso: string;
  timezone?: string | null;
  loadError?: string | null;
}

const emptySubscribe = () => () => {};

export function AnalyticsView({
  tasks,
  initialDate,
  initialNowIso,
  timezone,
  loadError,
}: AnalyticsViewProps) {
  const [referenceDate, setReferenceDate] = useState<string>(initialDate);
  const [now, setNow] = useState<Date>(() => new Date(initialNowIso));
  const { resolvedTheme } = useTheme();
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const isDark = isMounted && resolvedTheme === 'dark';

  const chartPalette = useMemo(
    () =>
      isDark
        ? {
            completed: '#22C55E',
            pending: '#F59E0B',
            missed: '#EF4444',
            plannedLine: '#94A3B8',
            completedLine: '#D98A4E',
          }
        : {
            completed: '#466846',
            pending: '#B06C28',
            missed: '#A63A2B',
            plannedLine: '#8F7A68',
            completedLine: '#4A2C1D',
          },
    [isDark]
  );

  const tooltipContentStyle = {
    backgroundColor: 'var(--popover)',
    borderColor: 'var(--border)',
    color: 'var(--popover-foreground)',
    borderRadius: '0.5rem',
    fontSize: '12px',
  };

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const dayTasks = useMemo(
    () => tasks.filter((t) => t.task_date === referenceDate && !t.is_rescheduled),
    [tasks, referenceDate]
  );

  const daily = useMemo(
    () => computeDailyProductivity(dayTasks, now, timezone),
    [dayTasks, now, timezone]
  );
  const weekly = useMemo(
    () => computeWeeklyAnalytics(tasks, referenceDate, now, timezone),
    [tasks, referenceDate, now, timezone]
  );
  const monthly = useMemo(
    () => computeMonthlyAnalytics(tasks, referenceDate, now, timezone),
    [tasks, referenceDate, now, timezone]
  );

  const overallTotals = useMemo(
    () => computeDailyProductivity(tasks, now, timezone),
    [tasks, now, timezone]
  );

  const dec6To31Stats = useMemo(() => {
    if (!referenceDate.startsWith('2026-12')) return null;
    const decWindowTasks = tasks.filter(
      (t) => isInDecember2026RoutineWindow(t.task_date) && !t.is_rescheduled
    );
    if (decWindowTasks.length === 0) return null;
    return computeDailyProductivity(decWindowTasks, now, timezone);
  }, [tasks, referenceDate, now, timezone]);

  const categoryCompletionChartData = useMemo(
    () =>
      monthly.categoryStats.map((c) => ({
        name: c.category,
        completed: c.completedCount,
        pending: c.pendingCount,
        missed: c.missedCount,
        rate: c.completionRate,
      })),
    [monthly.categoryStats]
  );

  const hasAnyTasks = tasks.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Productivity Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Real completion rates, planned vs completed hours, and category-wise consistency from
            your saved tasks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Reference Date:</span>
          <Input
            type="date"
            value={referenceDate}
            onChange={(e) => e.target.value && setReferenceDate(e.target.value)}
            className="w-[155px]"
          />
        </div>
      </div>

      {/* Completion Rates & Activity Totals */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Daily Rate</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">
              {daily.completionPercentage}%
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">{referenceDate}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Weekly Rate</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">
              {weekly.averageCompletionRate}%
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Selected week</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Monthly Rate</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">
              {monthly.monthlyCompletionRate}%
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">{monthly.monthLabel}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Completed Total</p>
            <p className="text-2xl font-semibold tabular-nums text-success mt-1">
              {overallTotals.completedCount}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Manually checked</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Pending Total</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">
              {overallTotals.pendingCount}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Active / upcoming</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Missed Total</p>
            <p className="text-2xl font-semibold tabular-nums text-destructive mt-1">
              {overallTotals.missedCount}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Unchecked past due</p>
          </CardContent>
        </Card>
      </section>

      {/* Weekly Insights Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Planned vs Completed (Week)</p>
              <p className="text-lg font-semibold tabular-nums mt-1">
                {weekly.totalProductiveHours}h / {weekly.totalPlannedHours}h
              </p>
            </div>
            <BarChart3 className="h-4 w-4 text-primary" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Most Productive Day (Week)</p>
              <p className="text-sm font-semibold mt-1.5">
                {weekly.mostProductiveDay ?? 'No completed tasks yet'}
              </p>
            </div>
            <Flame className="h-4 w-4 text-primary" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Top Monthly Days</p>
              <p className="text-xs font-medium mt-1.5">
                {monthly.mostProductiveDays.length === 0
                  ? 'No completed tasks this month'
                  : monthly.mostProductiveDays
                      .map((d) => `${d.date.slice(5)} (${d.completedCount})`)
                      .join(' · ')}
              </p>
            </div>
            <TrendingUp className="h-4 w-4 text-primary" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Most Missed Category (Week)</p>
              <p className="text-sm font-semibold mt-1.5">
                {weekly.mostFrequentlyMissedCategory ?? 'None missed'}
              </p>
            </div>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardContent>
        </Card>
      </section>

      {/* Charts: Weekly Activity Completion & Planned vs Completed Hours */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Weekly Completed vs Missed Activities</CardTitle>
            <CardDescription>Only manually checked tasks count as completed</CardDescription>
          </CardHeader>
          <CardContent className="h-72 min-w-0">
            {loadError ? (
              <div className="h-full flex items-center justify-center text-xs text-destructive text-center px-4">
                Failed to load analytics: {loadError}
              </div>
            ) : !hasAnyTasks ? (
              <div className="h-full flex items-center justify-center text-xs text-muted-foreground text-center px-4">
                No task records yet. Schedule and check off tasks to visualize weekly output.
              </div>
            ) : !isMounted ? (
              <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                Loading chart...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260} minWidth={0}>
                <BarChart data={weekly.days}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} stroke="var(--border)" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} stroke="var(--border)" />
                  <Tooltip
                    contentStyle={tooltipContentStyle}
                    itemStyle={{ color: 'var(--popover-foreground)' }}
                    labelStyle={{ color: 'var(--foreground)', fontWeight: 600 }}
                    cursor={{ fill: 'var(--accent)', opacity: 0.35 }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--muted-foreground)' }} />
                  <Bar dataKey="completedTasks" name="Completed" fill={chartPalette.completed} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="pendingTasks" name="Pending" fill={chartPalette.pending} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="missedTasks" name="Missed" fill={chartPalette.missed} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Planned Time vs Completed Hours (Week)</CardTitle>
            <CardDescription>Scheduled hours compared against completed hours</CardDescription>
          </CardHeader>
          <CardContent className="h-72 min-w-0">
            {!hasAnyTasks ? (
              <div className="h-full flex items-center justify-center text-xs text-muted-foreground text-center px-4">
                No scheduled time blocks yet.
              </div>
            ) : !isMounted ? (
              <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                Loading chart...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260} minWidth={0}>
                <LineChart data={weekly.days}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} stroke="var(--border)" />
                  <YAxis tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} stroke="var(--border)" />
                  <Tooltip
                    contentStyle={tooltipContentStyle}
                    itemStyle={{ color: 'var(--popover-foreground)' }}
                    labelStyle={{ color: 'var(--foreground)', fontWeight: 600 }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--muted-foreground)' }} />
                  <Line
                    type="monotone"
                    dataKey="plannedHours"
                    name="Planned Hours"
                    stroke={chartPalette.plannedLine}
                    strokeWidth={2}
                    dot={{ r: 3, fill: chartPalette.plannedLine }}
                  />
                  <Line
                    type="monotone"
                    dataKey="completedHours"
                    name="Completed Hours"
                    stroke={chartPalette.completedLine}
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: chartPalette.completedLine }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Category-wise Task Completion */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Category-Wise Completion ({monthly.monthLabel})</CardTitle>
            <CardDescription>Completed vs missed activities by category</CardDescription>
          </CardHeader>
          <CardContent className="h-72 min-w-0">
            {categoryCompletionChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                No tasks scheduled in {monthly.monthLabel}.
              </div>
            ) : !isMounted ? (
              <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                Loading chart...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260} minWidth={0}>
                <BarChart
                  data={categoryCompletionChartData}
                  layout="vertical"
                  margin={{ left: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                    stroke="var(--border)"
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={120}
                    tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                    stroke="var(--border)"
                  />
                  <Tooltip
                    contentStyle={tooltipContentStyle}
                    itemStyle={{ color: 'var(--popover-foreground)' }}
                    labelStyle={{ color: 'var(--foreground)', fontWeight: 600 }}
                    cursor={{ fill: 'var(--accent)', opacity: 0.35 }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--muted-foreground)' }} />
                  <Bar dataKey="completed" name="Completed" stackId="a" fill={chartPalette.completed} />
                  <Bar dataKey="pending" name="Pending" stackId="a" fill={chartPalette.pending} />
                  <Bar dataKey="missed" name="Missed" stackId="a" fill={chartPalette.missed} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Category Breakdown Table</CardTitle>
            <CardDescription>Completion rate &amp; planned time for {monthly.monthLabel}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {monthly.categoryStats.length === 0 ? (
              <p className="text-xs text-muted-foreground py-6 text-center">
                No category records yet for {monthly.monthLabel}.
              </p>
            ) : (
              monthly.categoryStats.map((c) => (
                <div key={c.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CategoryBadge category={c.category} />
                      <span className="text-muted-foreground tabular-nums">
                        {c.completedCount}/{c.plannedCount} tasks ·{' '}
                        {(c.plannedMinutes / 60).toFixed(1)}h planned
                      </span>
                    </div>
                    <span className="font-semibold tabular-nums">{c.completionRate}%</span>
                  </div>
                  <Progress value={c.completionRate} className="h-1.5" />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </section>

      {/* Monthly Heatmap */}
      <section>
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-primary" />
                Monthly Task Completion Heatmap — {monthly.monthLabel}
              </CardTitle>
              <CardDescription>
                Consistency Score: <strong>{monthly.consistencyScore}%</strong> (days ≥ 70%
                completion) · {monthly.totalCompleted}/{monthly.totalTasks} tasks ·{' '}
                {monthly.totalProductiveHours}h / {monthly.totalPlannedHours}h planned
                {dec6To31Stats
                  ? ` · Dec 6–31 Routine: ${dec6To31Stats.completedCount}/${dec6To31Stats.totalPlanned} (${dec6To31Stats.completionPercentage}%)`
                  : ''}
              </CardDescription>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span>Less</span>
              <span className="h-3 w-3 rounded-xs bg-secondary border border-border" />
              <span className="h-3 w-3 rounded-xs bg-[#DFC7AE] dark:bg-[#D98A4E]/25" />
              <span className="h-3 w-3 rounded-xs bg-[#BC8F66] dark:bg-[#D98A4E]/50" />
              <span className="h-3 w-3 rounded-xs bg-[#8B5A3C] dark:bg-[#D98A4E]/75" />
              <span className="h-3 w-3 rounded-xs bg-[#4A2C1D] dark:bg-[#D98A4E]" />
              <span>More</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 sm:grid-cols-10 md:grid-cols-11 gap-2">
              {monthly.heatmap.map((cell) => {
                const colorClass =
                  cell.intensity === 4
                    ? 'bg-[#4A2C1D] text-[#FAF6F0] dark:bg-[#D98A4E] dark:text-[#0F1117]'
                    : cell.intensity === 3
                      ? 'bg-[#8B5A3C] text-[#FAF6F0] dark:bg-[#D98A4E]/75 dark:text-[#0F1117]'
                      : cell.intensity === 2
                        ? 'bg-[#BC8F66] text-[#1C130E] dark:bg-[#D98A4E]/45 dark:text-[#F3F4F6]'
                        : cell.intensity === 1
                          ? 'bg-[#DFC7AE] text-[#241710] dark:bg-[#D98A4E]/25 dark:text-[#F3F4F6]'
                          : 'bg-secondary/70 text-muted-foreground';

                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => setReferenceDate(cell.date)}
                    title={`${cell.date}: ${cell.completedCount}/${cell.totalCount} completed`}
                    className={cn(
                      'rounded-lg border border-border/60 p-2 text-center transition-transform hover:scale-105 cursor-pointer',
                      colorClass,
                      cell.date === referenceDate && 'ring-2 ring-ring'
                    )}
                  >
                    <p className="text-xs font-semibold tabular-nums">{cell.dayOfMonth}</p>
                    <p className="text-[10px] opacity-80 tabular-nums">
                      {cell.totalCount > 0 ? `${cell.completedCount}/${cell.totalCount}` : '—'}
                    </p>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
