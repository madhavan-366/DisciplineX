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
  Plus,
  Repeat,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { computeDailyProductivity } from '@/lib/analytics';
import {
  isInDecember2026RoutineWindow,
  isMainWorkoutTitle,
} from '@/lib/master-schedule-dec2026';
import {
  formatClockInTimezone,
  formatTimeDisplay,
  getDateStringInTimezone,
  getMinutesInTimezone,
  getNowEpochMinutes,
  getTaskIntervalEpochMinutes,
} from '@/lib/scheduling';
import { fetchSubActivitiesForTasks } from '@/lib/supabase/sub-activities';
import {
  pauseTaskTimer,
  startTaskTimer,
  toggleManualTaskCompletion,
} from '@/lib/supabase/tasks';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { HelpTip } from '@/components/ui/help-tip';
import { Progress } from '@/components/ui/progress';
import { CategoryBadge } from '@/components/tasks/task-status-badge';
import { MainActivityCard } from '@/components/activities/main-activity-card';
import { TaskFormDialog } from '@/components/tasks/task-form-dialog';
import { DeleteConfirmDialog } from '@/components/tasks/delete-confirm-dialog';
import type {
  Profile,
  Task,
  TaskCategoryItem,
  TaskSubActivity,
  UserSettings,
} from '@/types/database';

interface DashboardViewProps {
  userId: string;
  profile: Profile | null;
  settings: UserSettings | null;
  initialNowIso: string;
  initialCategories: TaskCategoryItem[];
  initialTasks: Task[];
  initialSubActivities: TaskSubActivity[];
  initialDecTasks?: Task[];
  loadError?: string | null;
}

export function DashboardView({
  userId,
  profile,
  settings,
  initialNowIso,
  initialCategories,
  initialTasks,
  initialSubActivities,
  initialDecTasks = [],
  loadError,
}: DashboardViewProps) {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [subActivities, setSubActivities] = useState<TaskSubActivity[]>(initialSubActivities);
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

  const subsByTaskId = useMemo(() => {
    const map = new Map<string, TaskSubActivity[]>();
    for (const sub of subActivities) {
      const list = map.get(sub.task_id) ?? [];
      list.push(sub);
      map.set(sub.task_id, list);
    }
    return map;
  }, [subActivities]);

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
      toast.error(`Failed to refresh activities: ${error.message}`);
      return;
    }
    if (data) {
      const nextTasks = data as Task[];
      setTasks(nextTasks);
      const { data: subs, error: subErr } = await fetchSubActivitiesForTasks(
        supabase,
        userId,
        nextTasks.map((t) => t.id)
      );
      if (!subErr) {
        setSubActivities(subs);
      }
    }
  }, [userId, yesterdayStr, todayStr]);

  const handleSubActivitiesChanged = useCallback(
    (taskId: string, nextSubs: TaskSubActivity[], isStructuralEdit = false) => {
      setSubActivities((prev) => [
        ...prev.filter((s) => s.task_id !== taskId),
        ...nextSubs,
      ]);
      if (isStructuralEdit) {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === taskId && t.routine_id
              ? { ...t, is_routine_exception: true }
              : t
          )
        );
      }
    },
    []
  );

  const todaysTasks = useMemo(() => {
    return tasks
      .filter((t) => t.task_date === todayStr && !t.is_rescheduled)
      .sort((a, b) => getTaskIntervalEpochMinutes(a).start - getTaskIntervalEpochMinutes(b).start);
  }, [tasks, todayStr]);

  const stats = useMemo(
    () => computeDailyProductivity(todaysTasks, now, timezone),
    [todaysTasks, now, timezone]
  );

  const decOverallStats = useMemo(() => {
    const mergedById = new Map<string, Task>();
    for (const t of initialDecTasks) mergedById.set(t.id, t);
    for (const t of tasks) {
      if (isInDecember2026RoutineWindow(t.task_date)) {
        mergedById.set(t.id, t);
      }
    }
    const decTasks = Array.from(mergedById.values()).filter(
      (t) => isInDecember2026RoutineWindow(t.task_date) && !t.is_rescheduled
    );
    if (decTasks.length === 0) return null;
    return computeDailyProductivity(decTasks, now, timezone);
  }, [initialDecTasks, tasks, now, timezone]);

  const todaysWorkoutTask = useMemo(
    () => todaysTasks.find((t) => isMainWorkoutTitle(t.title)) ?? null,
    [todaysTasks]
  );
  const todaysCareTask = useMemo(
    () =>
      todaysTasks.find(
        (t) =>
          t.title.toLowerCase().includes('face / scalp care') ||
          t.title.toLowerCase().includes('hair/face care')
      ) ?? null,
    [todaysTasks]
  );

  const upcomingActivities = useMemo(() => {
    const nowEpochMins = getNowEpochMinutes(now, timezone);

    return tasks
      .filter((t) => {
        if (t.is_rescheduled || t.status === 'Completed' || t.status === 'Missed') return false;
        const interval = getTaskIntervalEpochMinutes(t);
        return interval.end >= nowEpochMins;
      })
      .sort((a, b) => getTaskIntervalEpochMinutes(a).start - getTaskIntervalEpochMinutes(b).start)
      .slice(0, 5);
  }, [tasks, now, timezone]);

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
            Add Activity
          </Button>
        </div>
      </section>

      {/* Visual Progress Indicator & Daily Stats (Main Activities only) */}
      <section className="space-y-4">
        <Card className="border-primary/25">
          <CardContent className="p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Daily Main Activity Progress
                  </p>
                  <HelpTip
                    title="How is completion percentage calculated?"
                    description="Only Main Activities scheduled for today (excluding rescheduled items) count toward this percentage: (Manually Completed Main Activities ÷ Total Scheduled Main Activities) × 100. Sub-activities have their own separate progress bar inside each card."
                  />
                </div>
                <p className="text-lg sm:text-xl font-semibold tabular-nums mt-0.5">
                  Today&apos;s Progress: {stats.completedCount} / {stats.totalPlanned} main activities completed –{' '}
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

        {(todaysWorkoutTask || todaysCareTask || decOverallStats) && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {todaysWorkoutTask && (
              <Card>
                <CardContent className="p-4 space-y-1">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Today&apos;s Workout
                  </p>
                  <p className="text-sm font-semibold truncate">
                    {todaysWorkoutTask.title.replace(/^(?:Main|Home) Workout\s*[–—-]\s*/i, '')}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {formatTimeDisplay(todaysWorkoutTask.start_time, timeFormat)} –{' '}
                    {formatTimeDisplay(todaysWorkoutTask.end_time, timeFormat)}
                  </p>
                </CardContent>
              </Card>
            )}
            {todaysCareTask && (
              <Card>
                <CardContent className="p-4 space-y-1">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Today&apos;s Face / Scalp Care
                  </p>
                  <p className="text-sm font-semibold truncate">
                    {todaysCareTask.title.replace(/^Daily Face \/ Scalp Care\s*[–—-]\s*/i, '')}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {todaysCareTask.description}
                  </p>
                </CardContent>
              </Card>
            )}
            {decOverallStats && (
              <Card>
                <CardContent className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium uppercase tracking-wider text-muted-foreground">
                      Dec 6–31 Routine
                    </span>
                    <span className="font-semibold tabular-nums">
                      {decOverallStats.completionPercentage}%
                    </span>
                  </div>
                  <p className="text-sm font-semibold tabular-nums">
                    {decOverallStats.completedCount} / {decOverallStats.totalPlanned} completed
                  </p>
                  <Progress value={decOverallStats.completionPercentage} className="h-1.5" />
                </CardContent>
              </Card>
            )}
          </div>
        )}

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
              <div className="flex items-center gap-1">
                <p className="text-xs text-muted-foreground">Missed</p>
                <HelpTip
                  title="What does Missed mean?"
                  description="An activity appears as Missed if its scheduled end time has already passed today and you have not manually checked it off yet (or if you logged it as Missed). DisciplineX never auto-completes overdue tasks—checking it off manually marks it Completed."
                  align="center"
                />
              </div>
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
            <Link href="/planner" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              Open Daily Planner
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
                  <Link href="/routines" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                    <Repeat className="h-4 w-4" /> Create Monthly Routine
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {todaysTasks.map((task) => (
                  <MainActivityCard
                    key={task.id}
                    task={task}
                    subActivities={subsByTaskId.get(task.id) ?? []}
                    userId={userId}
                    now={now}
                    timezone={timezone}
                    timeFormat={timeFormat}
                    onToggleMainTask={handleToggleCheck}
                    onStartPauseTimer={handleStartPause}
                    onEditTask={(t) => {
                      setEditingTask(t);
                      setTaskModalOpen(true);
                    }}
                    onDeleteTask={setDeleteTarget}
                    onSubActivitiesChanged={handleSubActivitiesChanged}
                  />
                ))}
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
        editingSubActivities={
          editingTask ? (subsByTaskId.get(editingTask.id) ?? []) : []
        }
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
