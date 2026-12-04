'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { addDays, format, parseISO } from 'date-fns';
import {
  BarChart3,
  Calendar,
  CalendarClock,
  CalendarDays,
  Clock,
  Edit3,
  Pause,
  Play,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { computeDailyProductivity } from '@/lib/analytics';
import {
  formatClockInTimezone,
  formatTimeDisplay,
  getDateStringInTimezone,
  getDisplayTaskStatus,
  getMinutesInTimezone,
  getTaskDurationMinutes,
  getTaskIntervalEpochMinutes,
} from '@/lib/scheduling';
import {
  pauseTaskTimer,
  startTaskTimer,
  toggleManualTaskCompletion,
} from '@/lib/supabase/tasks';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Checkbox } from '@/components/ui/checkbox';
import {
  CategoryBadge,
  LiveTaskTimer,
  PriorityBadge,
  StatusBadge,
} from '@/components/tasks/task-status-badge';
import { TaskFormDialog } from '@/components/tasks/task-form-dialog';
import { DeleteConfirmDialog } from '@/components/tasks/delete-confirm-dialog';
import { cn } from '@/lib/utils';
import type { Profile, Task, TaskCategoryItem, UserSettings } from '@/types/database';

interface DashboardViewProps {
  userId: string;
  profile: Profile | null;
  settings: UserSettings | null;
  initialNowIso: string;
  initialCategories: TaskCategoryItem[];
  initialTasks: Task[];
  loadError?: string | null;
}

export function DashboardView({
  userId,
  profile,
  settings,
  initialNowIso,
  initialCategories,
  initialTasks,
  loadError,
}: DashboardViewProps) {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [categories, setCategories] = useState<TaskCategoryItem[]>(initialCategories);
  const [now, setNow] = useState<Date>(() => new Date(initialNowIso));
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);

  const timeFormat = settings?.time_format ?? '12h';
  const timezone = settings?.timezone ?? null;

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const todayStr = getDateStringInTimezone(now, timezone);
  const yesterdayStr = format(addDays(parseISO(todayStr), -1), 'yyyy-MM-dd');

  const reloadTasks = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('user_id', userId)
      .gte('task_date', yesterdayStr)
      .lte('task_date', format(addDays(parseISO(todayStr), 7), 'yyyy-MM-dd'))
      .order('task_date', { ascending: true })
      .order('start_time', { ascending: true });

    if (error) {
      toast.error(`Failed to refresh tasks: ${error.message}`);
      return;
    }
    if (data) {
      setTasks(data as Task[]);
    }
  }, [userId, yesterdayStr, todayStr]);

  const todaysTasks = useMemo(() => {
    return tasks
      .filter((t) => t.task_date === todayStr && !t.is_rescheduled)
      .sort((a, b) => getTaskIntervalEpochMinutes(a).start - getTaskIntervalEpochMinutes(b).start);
  }, [tasks, todayStr]);

  const stats = useMemo(
    () => computeDailyProductivity(todaysTasks, now, timezone),
    [todaysTasks, now, timezone]
  );

  const upcomingActivities = useMemo(() => {
    const minsOfDay = getMinutesInTimezone(now, timezone);
    const nowEpochMins = Math.floor(parseISO(todayStr).getTime() / 60000) + minsOfDay;

    return tasks
      .filter((t) => {
        if (t.is_rescheduled || t.status === 'Completed') return false;
        const interval = getTaskIntervalEpochMinutes(t);
        return interval.end >= nowEpochMins;
      })
      .sort((a, b) => getTaskIntervalEpochMinutes(a).start - getTaskIntervalEpochMinutes(b).start)
      .slice(0, 5);
  }, [tasks, now, timezone, todayStr]);

  const greeting = useMemo(() => {
    const hour = Math.floor(getMinutesInTimezone(now, timezone) / 60);
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }, [now, timezone]);

  const firstName = profile?.full_name?.trim().split(' ')[0] || 'there';

  const formattedClock = useMemo(() => {
    return formatClockInTimezone(now, timeFormat, timezone);
  }, [now, timeFormat, timezone]);

  async function handleToggleCheck(task: Task, checked: boolean) {
    // Immediate optimistic update for responsive dashboard counters
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id
          ? {
              ...t,
              status: checked ? 'Completed' : 'Not Started',
              completed_at: checked ? new Date().toISOString() : null,
              timer_started_at: null,
            }
          : t
      )
    );

    const supabase = createClient();
    const { error } = await toggleManualTaskCompletion(supabase, userId, task, checked);
    if (error) {
      toast.error(error);
      await reloadTasks();
      return;
    }

    toast.success(checked ? `Completed "${task.title}"` : `Marked "${task.title}" as Pending`);
    await reloadTasks();
  }

  async function handleStartPause(task: Task) {
    const supabase = createClient();
    if (task.timer_started_at) {
      const { error } = await pauseTaskTimer(supabase, userId, task);
      if (error) toast.error(error);
      else toast.success('Timer paused');
    } else {
      const { error } = await startTaskTimer(supabase, userId, task);
      if (error) toast.error(error);
      else toast.success(`Started "${task.title}"`);
    }
    await reloadTasks();
  }

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-xs text-destructive">
          Failed to load tasks from Supabase: {loadError}
        </div>
      )}
      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p
            className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
            suppressHydrationWarning
          >
            {format(parseISO(todayStr), 'EEEE, MMMM d, yyyy')}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
            {greeting}, {firstName}
          </h1>
          <p className="text-sm text-muted-foreground">
            Stay consistent with your daily schedule and track every activity manually.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <div className="rounded-xl border border-border bg-card px-4 py-2 text-right">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Current Time</p>
            <p className="font-mono text-lg font-semibold tabular-nums" suppressHydrationWarning>
              {formattedClock}
            </p>
          </div>
          <Button
            onClick={() => {
              setEditingTask(null);
              setTaskModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Quick Add Task
          </Button>
        </div>
      </section>

      {/* Visual Progress Indicator & Daily Stats */}
      <section className="space-y-4">
        <Card className="border-primary/25">
          <CardContent className="p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Daily Progress
                </p>
                <p className="text-lg sm:text-xl font-semibold tabular-nums mt-0.5">
                  Today&apos;s Progress: {stats.completedCount} / {stats.totalPlanned} completed –{' '}
                  {stats.completionPercentage}%
                </p>
              </div>
              <span className="text-xs text-muted-foreground tabular-nums">
                Planned time: {(stats.plannedMinutes / 60).toFixed(1)}h · Completed:{' '}
                {(stats.completedPlannedMinutes / 60).toFixed(1)}h
              </span>
            </div>
            <Progress value={stats.completionPercentage} className="h-2.5" />
          </CardContent>
        </Card>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Scheduled Today</p>
              <p className="text-2xl font-semibold tabular-nums mt-1">{stats.totalPlanned}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Completed</p>
              <p className="text-2xl font-semibold tabular-nums text-success mt-1">
                {stats.completedCount}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Pending</p>
              <p className="text-2xl font-semibold tabular-nums mt-1">{stats.pendingCount}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Missed</p>
              <p className="text-2xl font-semibold tabular-nums text-destructive mt-1">
                {stats.missedCount}
              </p>
            </CardContent>
          </Card>
          <Card className="col-span-2 sm:col-span-1">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Completion Rate</p>
              <p className="text-2xl font-semibold tabular-nums mt-1">
                {stats.completionPercentage}%
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Main Two-Column Section: Today's Timetable + Upcoming Activities */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Today's Timetable */}
        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-primary" />
                Today&apos;s Timetable
              </CardTitle>
              <CardDescription>
                Check off each activity manually as you complete it
              </CardDescription>
            </div>
            <Link href="/planner">
              <Button variant="outline" size="sm">
                Open Daily Planner
              </Button>
            </Link>
          </CardHeader>

          <CardContent>
            {todaysTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-3">
                <p className="text-sm font-medium">No activities scheduled for today</p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Add an activity for today or generate your entire month from a Monthly Routine.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      setEditingTask(null);
                      setTaskModalOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" /> Add Activity
                  </Button>
                  <Link href="/routines">
                    <Button size="sm" variant="outline">
                      <Repeat className="h-4 w-4" /> Create Monthly Routine
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {todaysTasks.map((task) => {
                  const displayStatus = getDisplayTaskStatus(task, now, timezone);
                  const isCompleted = displayStatus === 'Completed';
                  const isMissed = displayStatus === 'Missed';
                  const dur = getTaskDurationMinutes(
                    task.start_time,
                    task.end_time,
                    task.crosses_midnight
                  );

                  return (
                    <div
                      key={task.id}
                      className={cn(
                        'rounded-xl border p-3.5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                        isCompleted
                          ? 'border-border/70 bg-background/60 opacity-85'
                          : isMissed
                            ? 'border-destructive/35 bg-destructive/5'
                            : 'border-border bg-card'
                      )}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="pt-0.5">
                          <Checkbox
                            checked={isCompleted}
                            onCheckedChange={(checked) => void handleToggleCheck(task, checked)}
                            aria-label={`Mark "${task.title}" completed`}
                          />
                        </div>
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                              {formatTimeDisplay(task.start_time, timeFormat)} –{' '}
                              {formatTimeDisplay(task.end_time, timeFormat)} ({dur}m)
                            </span>
                            <StatusBadge status={displayStatus} />
                            {task.routine_id && (
                              <span className="text-[10px] rounded bg-secondary px-1.5 py-0.5 text-muted-foreground">
                                Routine
                              </span>
                            )}
                          </div>
                          <p
                            className={cn(
                              'font-medium text-sm sm:text-base',
                              isCompleted && 'line-through text-muted-foreground'
                            )}
                          >
                            {task.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CategoryBadge category={task.category} />
                            <PriorityBadge priority={task.priority} />
                            <LiveTaskTimer task={task} />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 pl-7 sm:pl-0">
                        {!isCompleted && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleStartPause(task)}
                          >
                            {task.timer_started_at ? (
                              <>
                                <Pause className="h-3.5 w-3.5" /> Pause
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5" /> Start
                              </>
                            )}
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Edit ${task.title}`}
                          onClick={() => {
                            setEditingTask(task);
                            setTaskModalOpen(true);
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Delete ${task.title}`}
                          onClick={() => setDeleteTarget(task)}
                          className="text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Upcoming Activities & Quick Navigation */}
        <div className="lg:col-span-4 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                Upcoming Activities
              </CardTitle>
              <CardDescription>Next scheduled items on your timetable</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {upcomingActivities.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3">
                  No upcoming pending activities scheduled for the next 7 days.
                </p>
              ) : (
                upcomingActivities.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-lg border border-border bg-background/60 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-muted-foreground tabular-nums">
                        {t.task_date === todayStr ? 'Today' : t.task_date} ·{' '}
                        {formatTimeDisplay(t.start_time, timeFormat)}
                      </span>
                      <CategoryBadge category={t.category} />
                    </div>
                    <p className="text-sm font-medium truncate">{t.title}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Workspace Shortcuts</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-2">
              <Link
                href="/planner"
                className="flex items-center justify-between rounded-lg border border-border p-3 text-sm hover:bg-accent/50 transition-colors"
              >
                <span className="font-medium">Daily Planner</span>
                <CalendarDays className="h-4 w-4 text-primary" />
              </Link>
              <Link
                href="/routines"
                className="flex items-center justify-between rounded-lg border border-border p-3 text-sm hover:bg-accent/50 transition-colors"
              >
                <span className="font-medium">Monthly Routine Builder</span>
                <Repeat className="h-4 w-4 text-primary" />
              </Link>
              <Link
                href="/calendar"
                className="flex items-center justify-between rounded-lg border border-border p-3 text-sm hover:bg-accent/50 transition-colors"
              >
                <span className="font-medium">Monthly Calendar</span>
                <Calendar className="h-4 w-4 text-primary" />
              </Link>
              <Link
                href="/analytics"
                className="flex items-center justify-between rounded-lg border border-border p-3 text-sm hover:bg-accent/50 transition-colors"
              >
                <span className="font-medium">Productivity Analytics</span>
                <BarChart3 className="h-4 w-4 text-primary" />
              </Link>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Dialogs */}
      <TaskFormDialog
        open={taskModalOpen}
        onOpenChange={setTaskModalOpen}
        userId={userId}
        existingTasks={tasks}
        categories={categories}
        editingTask={editingTask}
        defaultDate={todayStr}
        defaultReminderMinutes={settings?.default_reminder_minutes ?? 10}
        timeFormat={timeFormat}
        onCategoryCreated={(cat) => setCategories((prev) => [...prev, cat])}
        onSaved={() => void reloadTasks()}
      />

      <DeleteConfirmDialog
        task={deleteTarget}
        userId={userId}
        onClose={() => setDeleteTarget(null)}
        onDeleted={() => void reloadTasks()}
      />
    </div>
  );
}
