'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { computeDailyProductivity, computeMonthlyAnalytics } from '@/lib/analytics';
import {
  DECEMBER_2026_END_DATE,
  DECEMBER_2026_START_DATE,
  isInDecember2026RoutineWindow,
  isMainWorkoutTitle,
} from '@/lib/master-schedule-dec2026';
import {
  getDisplayTaskStatus,
  getTaskIntervalEpochMinutes,
} from '@/lib/scheduling';
import { fetchSubActivitiesForTasks } from '@/lib/supabase/sub-activities';
import { toggleManualTaskCompletion } from '@/lib/supabase/tasks';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { MainActivityCard } from '@/components/activities/main-activity-card';
import { TaskFormDialog } from '@/components/tasks/task-form-dialog';
import { DeleteConfirmDialog } from '@/components/tasks/delete-confirm-dialog';
import { cn } from '@/lib/utils';
import type {
  Task,
  TaskCategoryItem,
  TaskSubActivity,
  UserSettings,
} from '@/types/database';

interface CalendarViewProps {
  userId: string;
  settings: UserSettings | null;
  todayStr: string;
  initialNowIso: string;
  initialCategories: TaskCategoryItem[];
  initialTasks: Task[];
  initialSubActivities: TaskSubActivity[];
  loadError?: string | null;
}

export function CalendarView({
  userId,
  settings,
  todayStr,
  initialNowIso,
  initialCategories,
  initialTasks,
  initialSubActivities,
  loadError,
}: CalendarViewProps) {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [subActivities, setSubActivities] = useState<TaskSubActivity[]>(initialSubActivities);
  const [categories, setCategories] = useState<TaskCategoryItem[]>(initialCategories);
  const [currentMonthDate, setCurrentMonthDate] = useState<string>(todayStr);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);

  const timeFormat = settings?.time_format ?? '12h';
  const timezone = settings?.timezone ?? null;
  const [now, setNow] = useState<Date>(() => new Date(initialNowIso));

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const subsByTaskId = useMemo(() => {
    const map = new Map<string, TaskSubActivity[]>();
    for (const sub of subActivities) {
      const list = map.get(sub.task_id) ?? [];
      list.push(sub);
      map.set(sub.task_id, list);
    }
    return map;
  }, [subActivities]);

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

  const reloadTasks = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('user_id', userId)
      .order('task_date', { ascending: true })
      .order('start_time', { ascending: true });
    if (error) {
      toast.error(`Failed to load calendar tasks: ${error.message}`);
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
      if (!subErr) setSubActivities(subs);
    }
  }, [userId]);

  const monthlyStats = useMemo(
    () => computeMonthlyAnalytics(tasks, currentMonthDate, now, timezone),
    [tasks, currentMonthDate, now, timezone]
  );

  const calendarDays = useMemo(() => {
    const base = parseISO(currentMonthDate);
    const mStart = startOfMonth(base);
    const mEnd = endOfMonth(base);
    return eachDayOfInterval({
      start: startOfWeek(mStart, { weekStartsOn: 0 }),
      end: endOfWeek(mEnd, { weekStartsOn: 0 }),
    });
  }, [currentMonthDate]);

  const isDecember2026 = currentMonthDate.startsWith('2026-12');

  const decRoutineWindowStats = useMemo(() => {
    if (!isDecember2026) return null;
    const windowTasks = tasks.filter(
      (t) => isInDecember2026RoutineWindow(t.task_date) && !t.is_rescheduled
    );
    return computeDailyProductivity(windowTasks, now, timezone);
  }, [isDecember2026, tasks, now, timezone]);

  const selectedDayTasks = useMemo(() => {
    return tasks
      .filter((t) => t.task_date === selectedDate && !t.is_rescheduled)
      .sort((a, b) => getTaskIntervalEpochMinutes(a).start - getTaskIntervalEpochMinutes(b).start);
  }, [tasks, selectedDate]);

  const selectedDayStats = useMemo(
    () => computeDailyProductivity(selectedDayTasks, now, timezone),
    [selectedDayTasks, now, timezone]
  );

  async function handleToggleCheck(task: Task, checked: boolean) {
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

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-xs text-destructive">
          Failed to load calendar tasks: {loadError}
        </div>
      )}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Calendar &amp; Monthly Overview</h1>
          <p className="text-sm text-muted-foreground">
            Inspect monthly progress, pick any date, and add or check off activities directly.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() =>
              setCurrentMonthDate(
                format(addMonths(parseISO(currentMonthDate), -1), 'yyyy-MM-dd')
              )
            }
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm font-semibold min-w-[140px] text-center">
            {monthlyStats.monthLabel}
          </span>
          <Button
            variant="outline"
            size="icon"
            onClick={() =>
              setCurrentMonthDate(
                format(addMonths(parseISO(currentMonthDate), 1), 'yyyy-MM-dd')
              )
            }
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setCurrentMonthDate(todayStr);
              setSelectedDate(todayStr);
            }}
          >
            Today
          </Button>
        </div>
      </div>

      {/* Monthly Completion Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Monthly Completion</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">
              {monthlyStats.monthlyCompletionRate}%
            </p>
            <Progress value={monthlyStats.monthlyCompletionRate} className="mt-2 h-1.5" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Scheduled</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">{monthlyStats.totalTasks}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Completed</p>
            <p className="text-2xl font-semibold tabular-nums text-success mt-1">
              {monthlyStats.totalCompleted}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Pending</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">
              {monthlyStats.totalPending}
            </p>
          </CardContent>
        </Card>
        <Card className="col-span-2 lg:col-span-1">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Missed</p>
            <p className="text-2xl font-semibold tabular-nums text-destructive mt-1">
              {monthlyStats.totalMissed}
            </p>
          </CardContent>
        </Card>
      </div>

      {isDecember2026 && decRoutineWindowStats && (
        <div className="rounded-xl border border-primary/25 bg-secondary/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-foreground">
            Active Master Routine Window: <span className="text-primary">Dec 6 (Sun) – Dec 31 (Thu), 2026</span>
          </span>
          <span className="text-muted-foreground tabular-nums">
            Dec 6–31 Completion:{' '}
            <strong className="text-foreground">
              {decRoutineWindowStats.completedCount}/{decRoutineWindowStats.totalPlanned} (
              {decRoutineWindowStats.completionPercentage}%)
            </strong>{' '}
            · Pending: {decRoutineWindowStats.pendingCount} · Missed: {decRoutineWindowStats.missedCount}
          </span>
        </div>
      )}

      {/* Main Split: Calendar Grid + Selected Date Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-8">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarIcon className="h-4 w-4 text-primary" />
                {monthlyStats.monthLabel}
              </CardTitle>
              <CardDescription>
                Green dot = completed · Amber dot = pending · Red dot = missed
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-muted-foreground pb-2">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-2">
              {calendarDays.map((day) => {
                const dStr = format(day, 'yyyy-MM-dd');
                const inMonth = isSameMonth(day, parseISO(currentMonthDate));
                const dayItems = tasks.filter(
                  (t) => t.task_date === dStr && !t.is_rescheduled
                );

                let comp = 0;
                let pend = 0;
                let miss = 0;
                for (const t of dayItems) {
                  const st = getDisplayTaskStatus(t, now, timezone);
                  if (st === 'Completed') comp++;
                  else if (st === 'Missed') miss++;
                  else pend++;
                }

                const isSelected = dStr === selectedDate;
                const isToday = dStr === todayStr;

                const highlightItem =
                  dayItems.find((t) => isMainWorkoutTitle(t.title)) ?? dayItems[0];
                const careTask = dayItems.find(
                  (t) =>
                    t.title.toLowerCase().includes('face / scalp care') ||
                    t.title.toLowerCase().includes('hair/face care')
                );
                const careText = `${careTask?.title ?? ''} ${careTask?.description ?? ''}`.toLowerCase();
                let careBadge: string | null = null;
                if (careText.includes('besan') || careText.includes('face mask')) {
                  careBadge = 'Face Mask';
                } else if (careText.includes('aloe vera') || careText.includes('rice flour')) {
                  careBadge = 'Aloe Gel';
                } else if (careText.includes('scalp massage') || careText.includes('curry leaf')) {
                  careBadge = 'Scalp Oil';
                } else if (careText.includes('sunscreen') || careText.includes('amla + bhringraj')) {
                  careBadge = 'Basic + Scalp';
                }

                const isDecRoutineDay =
                  dStr >= DECEMBER_2026_START_DATE && dStr <= DECEMBER_2026_END_DATE;

                return (
                  <button
                    key={dStr}
                    type="button"
                    onClick={() => setSelectedDate(dStr)}
                    className={cn(
                      'min-h-[88px] rounded-xl border p-2 text-left flex flex-col justify-between transition-colors hover:bg-accent/50 cursor-pointer',
                      !inMonth && 'opacity-35 bg-secondary/30',
                      isSelected
                        ? 'border-primary bg-secondary/60 ring-1 ring-primary'
                        : 'border-border bg-card',
                      isToday && !isSelected && 'border-primary/50'
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold tabular-nums">{format(day, 'd')}</span>
                      {dayItems.length > 0 && (
                        <span className="text-[10px] text-muted-foreground tabular-nums">
                          {comp}/{dayItems.length}
                        </span>
                      )}
                    </div>

                    {dayItems.length > 0 && (
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1">
                          {comp > 0 && (
                            <span
                              className="h-2 w-2 rounded-full bg-success"
                              title={`${comp} completed`}
                            />
                          )}
                          {pend > 0 && (
                            <span
                              className="h-2 w-2 rounded-full bg-warning"
                              title={`${pend} pending`}
                            />
                          )}
                          {miss > 0 && (
                            <span
                              className="h-2 w-2 rounded-full bg-destructive"
                              title={`${miss} missed`}
                            />
                          )}
                          {careBadge && (
                            <span className="text-[9px] rounded bg-secondary px-1 text-muted-foreground">
                              {careBadge}
                            </span>
                          )}
                          {isDecRoutineDay && dStr === DECEMBER_2026_START_DATE && (
                            <span className="text-[9px] rounded bg-primary/15 px-1 text-primary font-medium">
                              Start
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {highlightItem.title.replace(/^(?:Main|Home) Workout\s*[–—-]\s*/i, '')}
                        </p>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Selected Date Detail Panel */}
        <Card className="lg:col-span-4 h-fit">
          <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                {format(parseISO(selectedDate), 'EEE, MMM d, yyyy')}
              </CardTitle>
              <CardDescription>
                {selectedDayTasks.length} scheduled activit
                {selectedDayTasks.length === 1 ? 'y' : 'ies'}
                {selectedDayTasks.length > 0
                  ? ` · ${selectedDayStats.completedCount}/${selectedDayStats.totalPlanned} (${selectedDayStats.completionPercentage}%)`
                  : ''}
              </CardDescription>
            </div>
            <Button
              size="sm"
              onClick={() => {
                setEditingTask(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" /> Add Activity
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5 max-h-[760px] overflow-y-auto">
            {selectedDayTasks.length > 0 && (
              <div className="space-y-2 pb-1">
                <Progress value={selectedDayStats.completionPercentage} className="h-1.5" />
                {(() => {
                  const workoutTask = selectedDayTasks.find((t) =>
                    isMainWorkoutTitle(t.title)
                  );
                  const careTask = selectedDayTasks.find(
                    (t) =>
                      t.title.toLowerCase().includes('face / scalp care') ||
                      t.title.toLowerCase().includes('hair/face care')
                  );
                  if (!workoutTask && !careTask) return null;
                  return (
                    <div className="rounded-lg border border-border bg-secondary/40 p-2.5 space-y-1 text-xs">
                      {workoutTask && (
                        <p className="truncate">
                          <span className="font-medium text-foreground">Workout:</span>{' '}
                          <span className="text-muted-foreground">
                            {workoutTask.title.replace(/^(?:Main|Home) Workout\s*[–—-]\s*/i, '')}
                          </span>
                        </p>
                      )}
                      {careTask && (
                        <p className="truncate">
                          <span className="font-medium text-foreground">Face / Scalp:</span>{' '}
                          <span className="text-muted-foreground">
                            {careTask.description || careTask.title}
                          </span>
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
            {selectedDayTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-6 text-center space-y-2">
                <p className="text-xs text-muted-foreground">
                  No main activities scheduled on {selectedDate}.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingTask(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Activity to Date
                </Button>
              </div>
            ) : (
              selectedDayTasks.map((task) => (
                <MainActivityCard
                  key={task.id}
                  task={task}
                  subActivities={subsByTaskId.get(task.id) ?? []}
                  userId={userId}
                  now={now}
                  timezone={timezone}
                  timeFormat={timeFormat}
                  compact
                  showTimerActions={false}
                  onToggleMainTask={handleToggleCheck}
                  onEditTask={(t) => {
                    setEditingTask(t);
                    setFormOpen(true);
                  }}
                  onDeleteTask={setDeleteTarget}
                  onSubActivitiesChanged={handleSubActivitiesChanged}
                />
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <TaskFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        userId={userId}
        existingTasks={tasks}
        categories={categories}
        editingTask={editingTask}
        editingSubActivities={
          editingTask ? (subsByTaskId.get(editingTask.id) ?? []) : []
        }
        defaultDate={selectedDate}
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
