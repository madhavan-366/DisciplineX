'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDays,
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
  ChevronLeft,
  ChevronRight,
  Edit3,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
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
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  TASK_PRIORITIES,
  type Task,
  type TaskCategoryItem,
  type UserSettings,
} from '@/types/database';

interface TasksViewProps {
  userId: string;
  settings: UserSettings | null;
  initialDate: string;
  initialNowIso: string;
  initialCategories: TaskCategoryItem[];
  initialTasks: Task[];
  loadError?: string | null;
}

export function TasksView({
  userId,
  settings,
  initialDate,
  initialNowIso,
  initialCategories,
  initialTasks,
  loadError,
}: TasksViewProps) {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [categories, setCategories] = useState<TaskCategoryItem[]>(initialCategories);
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('day');
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<Task | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);

  const timeFormat = settings?.time_format ?? '12h';
  const timezone = settings?.timezone ?? null;
  const [now, setNow] = useState<Date>(() => new Date(initialNowIso));

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const categoryNames = useMemo(() => {
    const set = new Set<string>(DEFAULT_TASK_CATEGORIES);
    for (const c of categories) set.add(c.name);
    for (const t of tasks) set.add(t.category);
    return Array.from(set);
  }, [categories, tasks]);

  const reloadTasks = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('user_id', userId)
      .order('task_date', { ascending: true })
      .order('start_time', { ascending: true });
    if (error) {
      toast.error(`Failed to refresh tasks: ${error.message}`);
      return;
    }
    if (data) {
      setTasks(data as Task[]);
    }
  }, [userId]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      const disp = getDisplayTaskStatus(t, now, timezone);
      if (statusFilter !== 'ALL' && disp !== statusFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.description ?? ''} ${t.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, categoryFilter, priorityFilter, statusFilter, searchQuery, timezone, now]);

  const dayTasks = useMemo(() => {
    return filteredTasks
      .filter((t) => t.task_date === selectedDate && !t.is_rescheduled)
      .sort((a, b) => getTaskIntervalEpochMinutes(a).start - getTaskIntervalEpochMinutes(b).start);
  }, [filteredTasks, selectedDate]);

  const weekDays = useMemo(() => {
    const base = parseISO(selectedDate);
    const start = startOfWeek(base, { weekStartsOn: 1 });
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [selectedDate]);

  const monthCalendarDays = useMemo(() => {
    const base = parseISO(selectedDate);
    const mStart = startOfMonth(base);
    const mEnd = endOfMonth(base);
    const calStart = startOfWeek(mStart, { weekStartsOn: 1 });
    const calEnd = endOfWeek(mEnd, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: calStart, end: calEnd });
  }, [selectedDate]);

  function shiftPeriod(direction: -1 | 1) {
    const base = parseISO(selectedDate);
    if (viewMode === 'day') {
      setSelectedDate(format(addDays(base, direction), 'yyyy-MM-dd'));
    } else if (viewMode === 'week') {
      setSelectedDate(format(addDays(base, direction * 7), 'yyyy-MM-dd'));
    } else {
      setSelectedDate(format(addMonths(base, direction), 'yyyy-MM-dd'));
    }
  }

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

  const periodHeading = useMemo(() => {
    const base = parseISO(selectedDate);
    if (viewMode === 'day') return format(base, 'EEEE, MMM d, yyyy');
    if (viewMode === 'week') {
      const s = startOfWeek(base, { weekStartsOn: 1 });
      const e = addDays(s, 6);
      return `${format(s, 'MMM d')} – ${format(e, 'MMM d, yyyy')}`;
    }
    return format(base, 'MMMM yyyy');
  }, [selectedDate, viewMode]);

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-xs text-destructive">
          Failed to load tasks from Supabase: {loadError}
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Schedule &amp; Tasks</h1>
          <p className="text-sm text-muted-foreground">
            Manage daily activities across Day, Week, and Month views with manual completion.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingTask(null);
            setFormOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          New Task
        </Button>
      </div>

      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as 'day' | 'week' | 'month')}>
              <TabsList>
                <TabsTrigger value="day">Day</TabsTrigger>
                <TabsTrigger value="week">Week</TabsTrigger>
                <TabsTrigger value="month">Month</TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={() => shiftPeriod(-1)} aria-label="Previous">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm font-medium min-w-[180px] text-center">{periodHeading}</span>
              <Button variant="outline" size="icon" onClick={() => shiftPeriod(1)} aria-label="Next">
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedDate(initialDate)}
              >
                Today
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks..."
                className="pl-9"
              />
            </div>

            <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="ALL">All Categories</option>
              {categoryNames.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>

            <Select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="ALL">All Priorities</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>

            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="ALL">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Completed">Completed</option>
              <option value="Missed">Missed</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {viewMode === 'day' && (
        <div className="space-y-3">
          {dayTasks.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-sm font-medium">
                  No tasks matching your filters on {selectedDate}
                </p>
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingTask(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" /> Schedule a Task
                </Button>
              </CardContent>
            </Card>
          ) : (
            dayTasks.map((task) => {
              const dur = getTaskDurationMinutes(
                task.start_time,
                task.end_time,
                task.crosses_midnight
              );
              const dispStatus = getDisplayTaskStatus(task, now, timezone);
              const isDone = dispStatus === 'Completed';
              const isMissed = dispStatus === 'Missed';

              return (
                <Card key={task.id} className={cn(isMissed && 'border-destructive/30')}>
                  <CardContent className="p-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="pt-0.5">
                          <Checkbox
                            checked={isDone}
                            onCheckedChange={(checked) => void handleToggleCheck(task, checked)}
                            aria-label={`Mark "${task.title}" completed`}
                          />
                        </div>
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                              {formatTimeDisplay(task.start_time, timeFormat)} –{' '}
                              {formatTimeDisplay(task.end_time, timeFormat)} ({dur}m)
                              {task.crosses_midnight ? ' +1d' : ''}
                            </span>
                            <StatusBadge status={dispStatus} />
                          </div>
                          <h3
                            className={cn(
                              'font-semibold text-base',
                              isDone && 'line-through text-muted-foreground'
                            )}
                          >
                            {task.title}
                          </h3>
                          {task.description && (
                            <p className="text-xs text-muted-foreground">{task.description}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CategoryBadge category={task.category} />
                            <PriorityBadge priority={task.priority} />
                            <LiveTaskTimer task={task} />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
                        {!isDone && (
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
                        {!isDone && (
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Reschedule"
                            onClick={() => setRescheduleTarget(task)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Edit task"
                          onClick={() => {
                            setEditingTask(task);
                            setFormOpen(true);
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Delete task"
                          onClick={() => setDeleteTarget(task)}
                          className="text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      )}

      {viewMode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const dStr = format(day, 'yyyy-MM-dd');
            const items = filteredTasks
              .filter((t) => t.task_date === dStr && !t.is_rescheduled)
              .sort(
                (a, b) => getTaskIntervalEpochMinutes(a).start - getTaskIntervalEpochMinutes(b).start
              );
            const isToday = dStr === initialDate;

            return (
              <Card key={dStr} className={cn(isToday && 'border-primary/60')}>
                <CardHeader className="p-3 pb-2 border-b border-border">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold">{format(day, 'EEE')}</p>
                      <p className="text-xs text-muted-foreground">{format(day, 'MMM d')}</p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      onClick={() => {
                        setSelectedDate(dStr);
                        setEditingTask(null);
                        setFormOpen(true);
                      }}
                      aria-label={`Add task on ${dStr}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="p-2.5 space-y-2">
                  {items.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground py-4 text-center">No tasks</p>
                  ) : (
                    items.map((t) => {
                      const disp = getDisplayTaskStatus(t, now, timezone);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSelectedDate(dStr);
                            setViewMode('day');
                          }}
                          className={cn(
                            'w-full text-left rounded-lg border border-border p-2 text-xs space-y-1 hover:bg-accent/50 transition-colors cursor-pointer',
                            disp === 'Completed' && 'opacity-70',
                            disp === 'Missed' && 'border-destructive/40 bg-destructive/5'
                          )}
                        >
                          <p className="font-mono text-[10px] text-muted-foreground">
                            {formatTimeDisplay(t.start_time, timeFormat)}
                          </p>
                          <p className="font-medium line-clamp-2">{t.title}</p>
                          <StatusBadge status={disp} />
                        </button>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {viewMode === 'month' && (
        <Card>
          <CardContent className="p-4">
            <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-muted-foreground pb-2">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-2">
              {monthCalendarDays.map((day) => {
                const dStr = format(day, 'yyyy-MM-dd');
                const inMonth = isSameMonth(day, parseISO(selectedDate));
                const dayItems = filteredTasks.filter(
                  (t) => t.task_date === dStr && !t.is_rescheduled
                );
                const completed = dayItems.filter((t) => t.status === 'Completed').length;

                return (
                  <button
                    key={dStr}
                    type="button"
                    onClick={() => {
                      setSelectedDate(dStr);
                      setViewMode('day');
                    }}
                    className={cn(
                      'min-h-[84px] rounded-xl border border-border p-2 text-left flex flex-col justify-between transition-colors hover:bg-accent/50 cursor-pointer',
                      !inMonth && 'opacity-40 bg-secondary/30',
                      dStr === selectedDate && 'border-primary ring-1 ring-primary'
                    )}
                  >
                    <span className="text-xs font-semibold tabular-nums">{format(day, 'd')}</span>
                    {dayItems.length > 0 && (
                      <div className="space-y-0.5 text-[10px]">
                        <p className="font-medium text-foreground">{dayItems.length} tasks</p>
                        <p className="text-muted-foreground">
                          {completed}✓ / {dayItems.length - completed}○
                        </p>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <TaskFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        userId={userId}
        existingTasks={tasks}
        categories={categories}
        editingTask={editingTask}
        defaultDate={selectedDate}
        defaultReminderMinutes={settings?.default_reminder_minutes ?? 10}
        timeFormat={timeFormat}
        onCategoryCreated={(cat) => setCategories((prev) => [...prev, cat])}
        onSaved={reloadTasks}
      />

      <RescheduleDialog
        task={rescheduleTarget}
        userId={userId}
        existingTasks={tasks}
        timeFormat={timeFormat}
        onClose={() => setRescheduleTarget(null)}
        onSaved={reloadTasks}
      />

      <DeleteConfirmDialog
        task={deleteTarget}
        userId={userId}
        onClose={() => setDeleteTarget(null)}
        onDeleted={reloadTasks}
      />
    </div>
  );
}
