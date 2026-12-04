'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { computeDailyProductivity } from '@/lib/analytics';
import {
  formatTimeDisplay,
  getDisplayTaskStatus,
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import {
  CategoryBadge,
  LiveTaskTimer,
  PriorityBadge,
  StatusBadge,
} from '@/components/tasks/task-status-badge';
import { TaskFormDialog } from '@/components/tasks/task-form-dialog';
import { RescheduleDialog } from '@/components/tasks/reschedule-dialog';
import { DeleteConfirmDialog } from '@/components/tasks/delete-confirm-dialog';
import { cn } from '@/lib/utils';
import {
  DEFAULT_TASK_CATEGORIES,
  type DailyGoal,
  type Task,
  type TaskCategoryItem,
  type UserSettings,
} from '@/types/database';

interface PlannerViewProps {
  userId: string;
  settings: UserSettings | null;
  initialDate: string;
  initialNowIso: string;
  initialCategories: TaskCategoryItem[];
  initialTasks: Task[];
  initialGoal: DailyGoal | null;
  loadError?: string | null;
}

export function PlannerView({
  userId,
  settings,
  initialDate,
  initialNowIso,
  initialCategories,
  initialTasks,
  initialGoal,
  loadError,
}: PlannerViewProps) {
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [categories, setCategories] = useState<TaskCategoryItem[]>(initialCategories);
  const [goal, setGoal] = useState<DailyGoal | null>(initialGoal);
  const [savingGoal, setSavingGoal] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Pending' | 'Completed' | 'Missed'>(
    'ALL'
  );

  // MITs & daily intention
  const [mit1, setMit1] = useState(initialGoal?.mit_1 ?? '');
  const [mit1Done, setMit1Done] = useState(initialGoal?.mit_1_done ?? false);
  const [mit2, setMit2] = useState(initialGoal?.mit_2 ?? '');
  const [mit2Done, setMit2Done] = useState(initialGoal?.mit_2_done ?? false);
  const [mit3, setMit3] = useState(initialGoal?.mit_3 ?? '');
  const [mit3Done, setMit3Done] = useState(initialGoal?.mit_3_done ?? false);
  const [dailyNotes, setDailyNotes] = useState(initialGoal?.daily_notes ?? '');

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<Task | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);

  const timeFormat = settings?.time_format ?? '12h';
  const timezone = settings?.timezone ?? null;
  const todayStr = initialDate;
  const tomorrowStr = format(addDays(parseISO(initialDate), 1), 'yyyy-MM-dd');

  const categoryNames = useMemo(() => {
    const names = new Set<string>(DEFAULT_TASK_CATEGORIES);
    for (const c of categories) names.add(c.name);
    for (const t of tasks) names.add(t.category);
    return Array.from(names);
  }, [categories, tasks]);

  const loadForDate = useCallback(
    async (dateStr: string) => {
      const supabase = createClient();
      const targetObj = parseISO(dateStr);
      const [{ data: tasksData, error: tasksErr }, { data: goalData }] = await Promise.all([
        supabase
          .from('tasks')
          .select('*')
          .eq('user_id', userId)
          .gte('task_date', format(addDays(targetObj, -1), 'yyyy-MM-dd'))
          .lte('task_date', format(addDays(targetObj, 2), 'yyyy-MM-dd'))
          .order('task_date', { ascending: true })
          .order('start_time', { ascending: true }),
        supabase
          .from('daily_goals')
          .select('*')
          .eq('user_id', userId)
          .eq('goal_date', dateStr)
          .maybeSingle(),
      ]);

      if (tasksErr) toast.error(`Failed to load tasks: ${tasksErr.message}`);
      if (tasksData) setTasks(tasksData as Task[]);
      const g = (goalData as DailyGoal | null) ?? null;
      setGoal(g);
      setMit1(g?.mit_1 ?? '');
      setMit1Done(g?.mit_1_done ?? false);
      setMit2(g?.mit_2 ?? '');
      setMit2Done(g?.mit_2_done ?? false);
      setMit3(g?.mit_3 ?? '');
      setMit3Done(g?.mit_3_done ?? false);
      setDailyNotes(g?.daily_notes ?? '');
    },
    [userId]
  );

  const handleDateChange = useCallback(
    (nextDate: string) => {
      setSelectedDate(nextDate);
      void loadForDate(nextDate);
    },
    [loadForDate]
  );

  const dayTasks = useMemo(() => {
    return tasks
      .filter((t) => t.task_date === selectedDate && !t.is_rescheduled)
      .sort((a, b) => getTaskIntervalEpochMinutes(a).start - getTaskIntervalEpochMinutes(b).start);
  }, [tasks, selectedDate]);

  const [now, setNow] = useState<Date>(() => new Date(initialNowIso));

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const filteredDayTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dayTasks.filter((t) => {
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      const disp = getDisplayTaskStatus(t, now, timezone);
      if (statusFilter !== 'ALL' && disp !== statusFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.description ?? ''} ${t.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dayTasks, categoryFilter, statusFilter, searchQuery, timezone, now]);

  const stats = useMemo(
    () => computeDailyProductivity(dayTasks, now, timezone),
    [dayTasks, now, timezone]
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
      await loadForDate(selectedDate);
      return;
    }

    toast.success(checked ? `Completed "${task.title}"` : `Marked "${task.title}" as Pending`);
    await loadForDate(selectedDate);
  }

  async function handleStartPause(task: Task) {
    const supabase = createClient();
    if (task.timer_started_at) {
      await pauseTaskTimer(supabase, userId, task);
      toast.success('Timer paused');
    } else {
      await startTaskTimer(supabase, userId, task);
      toast.success(`Started "${task.title}"`);
    }
    await loadForDate(selectedDate);
  }

  async function saveDailyGoal() {
    setSavingGoal(true);
    const supabase = createClient();
    const payload = {
      user_id: userId,
      goal_date: selectedDate,
      mit_1: mit1.trim() || null,
      mit_1_done: mit1Done,
      mit_2: mit2.trim() || null,
      mit_2_done: mit2Done,
      mit_3: mit3.trim() || null,
      mit_3_done: mit3Done,
      daily_notes: dailyNotes.trim() || null,
    };

    const { data, error } = await supabase
      .from('daily_goals')
      .upsert(payload, { onConflict: 'user_id,goal_date' })
      .select('*')
      .single();

    setSavingGoal(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setGoal(data as DailyGoal);
    toast.success(`Saved priorities for ${selectedDate}`);
  }

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-xs text-destructive">
          Failed to load planner tasks: {loadError}
        </div>
      )}
      {/* Header & Date Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Daily Planner</h1>
          <p className="text-sm text-muted-foreground">
            Plan daily activities, assign time slots, and check off completed items manually.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() =>
              handleDateChange(format(addDays(parseISO(selectedDate), -1), 'yyyy-MM-dd'))
            }
            aria-label="Previous day"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Input
            type="date"
            value={selectedDate}
            onChange={(e) => e.target.value && handleDateChange(e.target.value)}
            className="w-[155px]"
          />
          <Button
            variant="outline"
            size="icon"
            onClick={() =>
              handleDateChange(format(addDays(parseISO(selectedDate), 1), 'yyyy-MM-dd'))
            }
            aria-label="Next day"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            variant={selectedDate === todayStr ? 'default' : 'secondary'}
            size="sm"
            onClick={() => handleDateChange(todayStr)}
          >
            Today
          </Button>
          <Button
            variant={selectedDate === tomorrowStr ? 'default' : 'secondary'}
            size="sm"
            onClick={() => handleDateChange(tomorrowStr)}
          >
            Tomorrow
          </Button>
          <Button
            onClick={() => {
              setEditingTask(null);
              setTaskModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Activity
          </Button>
        </div>
      </div>

      {/* Day Summary & Progress */}
      <Card>
        <CardContent className="p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold">
              {format(parseISO(selectedDate), 'EEEE, MMM d, yyyy')} — {stats.completedCount} /{' '}
              {stats.totalPlanned} completed ({stats.completionPercentage}%)
            </span>
            <div className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
              <span>Pending: {stats.pendingCount}</span>
              <span className="text-destructive">Missed: {stats.missedCount}</span>
              <span>Planned: {(stats.plannedMinutes / 60).toFixed(1)}h</span>
            </div>
          </div>
          <Progress value={stats.completionPercentage} />
        </CardContent>
      </Card>

      {/* Main Content: Schedule Timetable + Top 3 Priorities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 space-y-4">
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search activities..."
                className="pl-9"
              />
            </div>
            <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="ALL">All Categories</option>
              {categoryNames.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </Select>
            <Select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | 'Pending' | 'Completed' | 'Missed')
              }
            >
              <option value="ALL">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Completed">Completed</option>
              <option value="Missed">Missed</option>
            </Select>
          </div>

          {/* Timetable Card */}
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Scheduled Activities</CardTitle>
                <CardDescription>
                  Tasks remain Pending/Missed until manually checked off
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditingTask(null);
                  setTaskModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </CardHeader>
            <CardContent>
              {filteredDayTasks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-3">
                  <p className="text-sm font-medium">
                    No activities scheduled for {selectedDate}
                  </p>
                  <Button
                    size="sm"
                    onClick={() => {
                      setEditingTask(null);
                      setTaskModalOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" /> Schedule Activity
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {filteredDayTasks.map((task) => {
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
                          'py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                          isCompleted && 'opacity-80'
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
                                  {task.is_routine_exception ? 'Routine (Edited)' : 'Routine'}
                                </span>
                              )}
                            </div>
                            <p
                              className={cn(
                                'font-medium text-sm sm:text-base',
                                isCompleted && 'line-through text-muted-foreground',
                                isMissed && 'text-foreground'
                              )}
                            >
                              {task.title}
                            </p>
                            {task.description && (
                              <p className="text-xs text-muted-foreground">{task.description}</p>
                            )}
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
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
                          {!isCompleted && (
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Reschedule"
                              aria-label={`Reschedule ${task.title}`}
                              onClick={() => setRescheduleTarget(task)}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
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
        </div>

        {/* Top 3 Daily Priorities & Notes */}
        <Card className="lg:col-span-4 h-fit">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Top 3 Priorities</CardTitle>
            <CardDescription>Most important outcomes for {selectedDate}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {[
              { idx: 1, val: mit1, setVal: setMit1, done: mit1Done, setDone: setMit1Done },
              { idx: 2, val: mit2, setVal: setMit2, done: mit2Done, setDone: setMit2Done },
              { idx: 3, val: mit3, setVal: setMit3, done: mit3Done, setDone: setMit3Done },
            ].map((m) => (
              <div key={m.idx} className="flex items-center gap-2.5">
                <Checkbox
                  checked={m.done}
                  onCheckedChange={m.setDone}
                  aria-label={`Mark priority ${m.idx} done`}
                />
                <Input
                  value={m.val}
                  onChange={(e) => m.setVal(e.target.value)}
                  placeholder={`Priority #${m.idx}`}
                  className={cn('h-9 text-sm', m.done && 'line-through text-muted-foreground')}
                />
              </div>
            ))}

            <div className="space-y-1.5 pt-1">
              <Label htmlFor="daily_notes">Daily Notes</Label>
              <Textarea
                id="daily_notes"
                rows={3}
                placeholder="Key reminders or focus intentions for the day..."
                value={dailyNotes}
                onChange={(e) => setDailyNotes(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-muted-foreground">
                {goal ? 'Saved in Supabase' : 'Not saved yet'}
              </span>
              <Button size="sm" disabled={savingGoal} onClick={() => void saveDailyGoal()}>
                {savingGoal ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save Priorities
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Dialogs */}
      <TaskFormDialog
        open={taskModalOpen}
        onOpenChange={setTaskModalOpen}
        userId={userId}
        existingTasks={tasks}
        categories={categories}
        editingTask={editingTask}
        defaultDate={selectedDate}
        defaultReminderMinutes={settings?.default_reminder_minutes ?? 10}
        timeFormat={timeFormat}
        onCategoryCreated={(cat) => setCategories((prev) => [...prev, cat])}
        onSaved={() => void loadForDate(selectedDate)}
      />

      <RescheduleDialog
        task={rescheduleTarget}
        userId={userId}
        existingTasks={tasks}
        timeFormat={timeFormat}
        onClose={() => setRescheduleTarget(null)}
        onSaved={() => void loadForDate(selectedDate)}
      />

      <DeleteConfirmDialog
        task={deleteTarget}
        userId={userId}
        onClose={() => setDeleteTarget(null)}
        onDeleted={() => void loadForDate(selectedDate)}
      />
    </div>
  );
}
