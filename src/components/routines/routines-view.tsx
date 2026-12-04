'use client';

import { useCallback, useMemo, useState } from 'react';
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
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Loader2,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { DAY_NAMES_SHORT, ROUTINE_REPEAT_LABELS } from '@/lib/constants';
import {
  computeEndTimeFromDuration,
  formatTimeDisplay,
  generateRoutineDatesForActivity,
  validateTaskTimeRange,
} from '@/lib/scheduling';
import {
  createRoutineAndGenerateTasks,
  deleteRoutineWithOption,
  updateRoutineAndApplyFutureTasks,
  type RoutineActivityDraft,
} from '@/lib/supabase/routines';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CategoryBadge } from '@/components/tasks/task-status-badge';
import { cn } from '@/lib/utils';
import {
  DEFAULT_TASK_CATEGORIES,
  ROUTINE_REPEAT_PATTERNS,
  TASK_PRIORITIES,
  type Routine,
  type RoutineActivity,
  type RoutineRepeatPattern,
  type Task,
  type TaskCategoryItem,
  type TaskPriority,
  type UserSettings,
} from '@/types/database';

interface RoutinesViewProps {
  userId: string;
  settings: UserSettings | null;
  todayStr: string;
  initialCategories: TaskCategoryItem[];
  initialRoutines: Routine[];
  initialActivities: RoutineActivity[];
  initialTasks: Task[];
  schemaMissing?: boolean;
  loadError?: string | null;
}

function makeEmptyActivity(): RoutineActivityDraft {
  return {
    title: '',
    description: '',
    category: 'Personal',
    priority: 'Medium',
    start_time: '06:00',
    end_time: '07:00',
    crosses_midnight: false,
    repeat_pattern: 'daily',
    repeat_days: [0, 1, 2, 3, 4, 5, 6],
  };
}

export function RoutinesView({
  userId,
  settings,
  todayStr,
  initialCategories,
  initialRoutines,
  initialActivities,
  initialTasks,
  schemaMissing = false,
  loadError = null,
}: RoutinesViewProps) {
  const [routines, setRoutines] = useState<Routine[]>(initialRoutines);
  const [activities, setActivities] = useState<RoutineActivity[]>(initialActivities);
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [calendarMonth, setCalendarMonth] = useState<string>(todayStr);

  // Create/Edit Routine Dialog
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<Routine | null>(null);
  const [routineName, setRoutineName] = useState('');
  const [routineDesc, setRoutineDesc] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(() =>
    format(addDays(addMonths(parseISO(todayStr), 1), -1), 'yyyy-MM-dd')
  );
  const [draftActivities, setDraftActivities] = useState<RoutineActivityDraft[]>([
    makeEmptyActivity(),
  ]);
  const [saving, setSaving] = useState(false);

  // Delete Confirmation
  const [deleteTarget, setDeleteTarget] = useState<Routine | null>(null);
  const [deleteFutureTasks, setDeleteFutureTasks] = useState(true);

  const timeFormat = settings?.time_format ?? '12h';

  const categoryNames = useMemo(() => {
    const names = new Set<string>(DEFAULT_TASK_CATEGORIES);
    for (const c of initialCategories) names.add(c.name);
    for (const a of activities) names.add(a.category);
    return Array.from(names);
  }, [initialCategories, activities]);

  const reloadAll = useCallback(async () => {
    const supabase = createClient();
    const [{ data: rData }, { data: aData }, { data: tData }] = await Promise.all([
      supabase
        .from('routines')
        .select('*')
        .eq('user_id', userId)
        .order('start_date', { ascending: false }),
      supabase
        .from('routine_activities')
        .select('*')
        .eq('user_id', userId)
        .order('sort_order', { ascending: true }),
      supabase
        .from('tasks')
        .select('*')
        .eq('user_id', userId)
        .not('routine_id', 'is', null)
        .order('task_date', { ascending: true })
        .order('start_time', { ascending: true }),
    ]);

    if (rData) setRoutines(rData as Routine[]);
    if (aData) setActivities(aData as RoutineActivity[]);
    if (tData) setTasks(tData as Task[]);
  }, [userId]);

  function openNewRoutine() {
    setEditingRoutine(null);
    setRoutineName('');
    setRoutineDesc('');
    setStartDate(todayStr);
    setEndDate(format(addDays(addMonths(parseISO(todayStr), 1), -1), 'yyyy-MM-dd'));
    setDraftActivities([
      {
        title: 'Exercise',
        description: '',
        category: 'Health & Fitness',
        priority: 'High',
        start_time: '06:00',
        end_time: '07:00',
        crosses_midnight: false,
        repeat_pattern: 'daily',
        repeat_days: [0, 1, 2, 3, 4, 5, 6],
      },
    ]);
    setModalOpen(true);
  }

  function openEditRoutine(routine: Routine) {
    setEditingRoutine(routine);
    setRoutineName(routine.name);
    setRoutineDesc(routine.description || '');
    setStartDate(routine.start_date);
    setEndDate(routine.end_date);
    const routineActs = activities
      .filter((a) => a.routine_id === routine.id)
      .map((a) => ({
        id: a.id,
        title: a.title,
        description: a.description || '',
        category: a.category,
        priority: a.priority,
        start_time: a.start_time.slice(0, 5),
        end_time: a.end_time.slice(0, 5),
        crosses_midnight: a.crosses_midnight,
        repeat_pattern: a.repeat_pattern,
        repeat_days: a.repeat_days,
      }));
    setDraftActivities(routineActs.length > 0 ? routineActs : [makeEmptyActivity()]);
    setModalOpen(true);
  }

  function updateActivity(idx: number, patch: Partial<RoutineActivityDraft>) {
    setDraftActivities((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  }

  function handlePatternChange(idx: number, pattern: RoutineRepeatPattern) {
    let days = [0, 1, 2, 3, 4, 5, 6];
    if (pattern === 'weekdays') days = [1, 2, 3, 4, 5];
    else if (pattern === 'weekends') days = [0, 6];
    else if (pattern === 'custom') days = draftActivities[idx]?.repeat_days ?? [1, 3, 5];
    updateActivity(idx, { repeat_pattern: pattern, repeat_days: days });
  }

  function toggleCustomDay(idx: number, dow: number) {
    const current = draftActivities[idx]?.repeat_days ?? [];
    const next = current.includes(dow)
      ? current.filter((d) => d !== dow)
      : [...current, dow].sort();
    updateActivity(idx, { repeat_pattern: 'custom', repeat_days: next });
  }

  const estimatedTaskCount = useMemo(() => {
    if (!startDate || !endDate || endDate < startDate) return 0;
    return draftActivities.reduce((sum, act) => {
      if (!act.title.trim()) return sum;
      return (
        sum +
        generateRoutineDatesForActivity(
          startDate,
          endDate,
          act.repeat_pattern,
          act.repeat_days
        ).length
      );
    }, 0);
  }, [draftActivities, startDate, endDate]);

  async function handleSaveRoutine() {
    if (!routineName.trim()) {
      toast.error('Routine name is required');
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      toast.error('End date must be on or after start date');
      return;
    }
    if (draftActivities.length === 0) {
      toast.error('Add at least one activity to this routine');
      return;
    }

    for (let i = 0; i < draftActivities.length; i++) {
      const act = draftActivities[i];
      if (!act.title.trim()) {
        toast.error(`Activity #${i + 1} needs a name`);
        return;
      }
      const rangeCheck = validateTaskTimeRange(act.start_time, act.end_time, act.crosses_midnight);
      if (!rangeCheck.valid) {
        toast.error(`Activity "${act.title}": ${rangeCheck.error}`);
        return;
      }
      if (act.repeat_pattern === 'custom' && act.repeat_days.length === 0) {
        toast.error(`Select at least one repeat day for "${act.title}"`);
        return;
      }
    }

    setSaving(true);
    const supabase = createClient();

    if (editingRoutine) {
      const { generatedCount, error } = await updateRoutineAndApplyFutureTasks(
        supabase,
        userId,
        editingRoutine.id,
        {
          name: routineName,
          description: routineDesc,
          start_date: startDate,
          end_date: endDate,
          activities: draftActivities,
        },
        todayStr
      );
      setSaving(false);
      if (error) {
        toast.error(error);
        return;
      }
      toast.success(
        `Routine updated — ${generatedCount} future task${generatedCount === 1 ? '' : 's'} scheduled (past & completed tasks preserved)`
      );
    } else {
      const { generatedCount, error } = await createRoutineAndGenerateTasks(supabase, userId, {
        name: routineName,
        description: routineDesc,
        start_date: startDate,
        end_date: endDate,
        activities: draftActivities,
      });
      setSaving(false);
      if (error) {
        toast.error(error);
        return;
      }
      toast.success(
        `Routine created — generated ${generatedCount} daily task${generatedCount === 1 ? '' : 's'}`
      );
    }

    setModalOpen(false);
    await reloadAll();
  }

  async function handleDeleteRoutine() {
    if (!deleteTarget) return;
    setSaving(true);
    const supabase = createClient();
    const { error } = await deleteRoutineWithOption(
      supabase,
      userId,
      deleteTarget.id,
      deleteFutureTasks,
      todayStr
    );
    setSaving(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success(`Deleted routine "${deleteTarget.name}"`);
    setDeleteTarget(null);
    await reloadAll();
  }

  const monthCalendarDays = useMemo(() => {
    const base = parseISO(calendarMonth);
    const mStart = startOfMonth(base);
    const mEnd = endOfMonth(base);
    return eachDayOfInterval({
      start: startOfWeek(mStart, { weekStartsOn: 1 }),
      end: endOfWeek(mEnd, { weekStartsOn: 1 }),
    });
  }, [calendarMonth]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Monthly Routine Planner</h1>
          <p className="text-sm text-muted-foreground">
            Define your recurring daily or weekday activities once and generate tasks for an entire
            month automatically.
          </p>
        </div>
        <Button onClick={openNewRoutine} disabled={schemaMissing}>
          <Plus className="h-4 w-4" /> Create Monthly Routine
        </Button>
      </div>

      {schemaMissing && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="p-4 flex items-start gap-3 text-sm">
            <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-destructive">
                Monthly Routine Database Migration Required
              </p>
              <p className="text-xs text-muted-foreground">
                Your connected Supabase database is missing the{' '}
                <code className="font-mono text-foreground">routines</code>,{' '}
                <code className="font-mono text-foreground">routine_activities</code>, and{' '}
                <code className="font-mono text-foreground">task_categories</code> tables. Run{' '}
                <code className="font-mono text-foreground">
                  supabase/migrations/20261204000003_personal_productivity_and_routines.sql
                </code>{' '}
                in your Supabase SQL Editor, then refresh this page.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {loadError && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="p-4 text-xs text-destructive">
            Failed to load routines from Supabase: {loadError}
          </CardContent>
        </Card>
      )}

      {/* Existing Routines */}
      {routines.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <Repeat className="h-8 w-8 text-primary mx-auto" />
            <div className="space-y-1">
              <p className="font-medium">No routines created yet</p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Create a one-month routine (e.g., Exercise 6–7 AM daily, Learning 9–10 AM Mon–Fri,
                Reading 8–8:30 PM daily) to populate your entire calendar in seconds.
              </p>
            </div>
            <Button size="sm" onClick={openNewRoutine}>
              <Plus className="h-4 w-4" /> Create First Routine
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {routines.map((routine) => {
            const routineActs = activities.filter((a) => a.routine_id === routine.id);
            const routineTasks = tasks.filter(
              (t) => t.routine_id === routine.id && !t.is_rescheduled
            );
            const completedCount = routineTasks.filter((t) => t.status === 'Completed').length;

            return (
              <Card key={routine.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">{routine.name}</CardTitle>
                      <CardDescription>
                        {routine.start_date} → {routine.end_date} · {routineTasks.length} tasks (
                        {completedCount} completed)
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Edit ${routine.name}`}
                        onClick={() => openEditRoutine(routine)}
                      >
                        <Edit3 className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Delete ${routine.name}`}
                        onClick={() => {
                          setDeleteFutureTasks(true);
                          setDeleteTarget(routine);
                        }}
                        className="text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  {routine.description && (
                    <p className="text-xs text-muted-foreground pb-1">{routine.description}</p>
                  )}
                  {routineActs.map((act) => (
                    <div
                      key={act.id}
                      className="rounded-lg border border-border bg-background/60 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-muted-foreground tabular-nums">
                          {formatTimeDisplay(act.start_time, timeFormat)}–
                          {formatTimeDisplay(act.end_time, timeFormat)}
                        </span>
                        <span className="font-medium truncate">{act.title}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <CategoryBadge category={act.category} />
                        <Badge variant="secondary" className="text-[10px]">
                          {act.repeat_pattern === 'custom'
                            ? act.repeat_days.map((d) => DAY_NAMES_SHORT[d]).join(', ')
                            : ROUTINE_REPEAT_LABELS[act.repeat_pattern]}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Selected Month Routine Calendar */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-primary" />
              Routine Schedule Calendar — {format(parseISO(calendarMonth), 'MMMM yyyy')}
            </CardTitle>
            <CardDescription>
              Visual overview of routine-generated tasks across the selected month
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() =>
                setCalendarMonth(
                  format(addMonths(parseISO(calendarMonth), -1), 'yyyy-MM-dd')
                )
              }
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setCalendarMonth(todayStr)}
            >
              This Month
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() =>
                setCalendarMonth(
                  format(addMonths(parseISO(calendarMonth), 1), 'yyyy-MM-dd')
                )
              }
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-muted-foreground pb-2">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {monthCalendarDays.map((day) => {
              const dStr = format(day, 'yyyy-MM-dd');
              const inMonth = isSameMonth(day, parseISO(calendarMonth));
              const dayItems = tasks.filter(
                (t) => t.task_date === dStr && !t.is_rescheduled
              );

              return (
                <div
                  key={dStr}
                  className={cn(
                    'min-h-[82px] rounded-xl border border-border p-2 flex flex-col justify-between',
                    !inMonth && 'opacity-40 bg-secondary/30',
                    dStr === todayStr && 'border-primary'
                  )}
                >
                  <span className="text-xs font-semibold tabular-nums">{format(day, 'd')}</span>
                  {dayItems.length > 0 && (
                    <div className="space-y-0.5 mt-1">
                      {dayItems.slice(0, 2).map((t) => (
                        <p
                          key={t.id}
                          className={cn(
                            'text-[10px] truncate rounded px-1 py-0.5 bg-secondary',
                            t.status === 'Completed' && 'line-through opacity-70'
                          )}
                        >
                          {t.title}
                        </p>
                      ))}
                      {dayItems.length > 2 && (
                        <p className="text-[10px] text-muted-foreground">
                          +{dayItems.length - 2} more
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Create / Edit Routine Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogHeader>
          <DialogTitle>
            {editingRoutine ? 'Edit Routine & Update Future Tasks' : 'Create Monthly Routine'}
          </DialogTitle>
          <DialogDescription>
            {editingRoutine
              ? 'Changes apply to today and future uncompleted routine tasks while preserving past history and individual task edits.'
              : 'Choose a date range (defaults to 1 month) and add recurring activities.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="routine_name">Routine Name *</Label>
            <Input
              id="routine_name"
              placeholder="e.g. December Core Routine"
              value={routineName}
              onChange={(e) => setRoutineName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="routine_desc">Description (optional)</Label>
            <Textarea
              id="routine_desc"
              rows={2}
              placeholder="Focus theme or goals for this month..."
              value={routineDesc}
              onChange={(e) => setRoutineDesc(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="routine_start">Start Date *</Label>
              <Input
                id="routine_start"
                type="date"
                value={startDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setStartDate(val);
                  if (val && !editingRoutine) {
                    setEndDate(
                      format(addDays(addMonths(parseISO(val), 1), -1), 'yyyy-MM-dd')
                    );
                  }
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="routine_end">End Date *</Label>
              <Input
                id="routine_end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          {/* Activities List */}
          <div className="space-y-3 border-t border-border pt-3">
            <div className="flex items-center justify-between">
              <Label>Routine Activities ({draftActivities.length})</Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setDraftActivities((prev) => [...prev, makeEmptyActivity()])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add Activity
              </Button>
            </div>

            {draftActivities.map((act, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-border bg-secondary/30 p-3 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Activity #{idx + 1}
                  </span>
                  {draftActivities.length > 1 && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive"
                      onClick={() =>
                        setDraftActivities((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove activity ${idx + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>

                <Input
                  placeholder="Activity name (e.g. Exercise, Reading, Learning)"
                  value={act.title}
                  onChange={(e) => updateActivity(idx, { title: e.target.value })}
                />

                <div className="grid grid-cols-2 gap-2">
                  <Select
                    value={act.category}
                    onChange={(e) => updateActivity(idx, { category: e.target.value })}
                    aria-label="Activity category"
                  >
                    {categoryNames.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={act.priority}
                    onChange={(e) =>
                      updateActivity(idx, { priority: e.target.value as TaskPriority })
                    }
                    aria-label="Activity priority"
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 items-end">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Start</Label>
                    <Input
                      type="time"
                      value={act.start_time}
                      onChange={(e) => updateActivity(idx, { start_time: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">End</Label>
                    <Input
                      type="time"
                      value={act.end_time}
                      onChange={(e) => updateActivity(idx, { end_time: e.target.value })}
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex gap-1">
                    {[30, 60, 90].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          const res = computeEndTimeFromDuration(act.start_time, m);
                          updateActivity(idx, {
                            end_time: res.endTime,
                            crosses_midnight: res.crossesMidnight,
                          });
                        }}
                        className="flex-1 rounded-md border border-border bg-card py-1.5 text-[11px] hover:bg-accent cursor-pointer"
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-[11px]">Repeat Schedule</Label>
                  <Select
                    value={act.repeat_pattern}
                    onChange={(e) =>
                      handlePatternChange(idx, e.target.value as RoutineRepeatPattern)
                    }
                  >
                    {ROUTINE_REPEAT_PATTERNS.map((pat) => (
                      <option key={pat} value={pat}>
                        {ROUTINE_REPEAT_LABELS[pat]}
                      </option>
                    ))}
                  </Select>

                  {act.repeat_pattern === 'custom' && (
                    <div className="flex flex-wrap gap-1">
                      {DAY_NAMES_SHORT.map((dn, dow) => {
                        const active = act.repeat_days.includes(dow);
                        return (
                          <button
                            key={dn}
                            type="button"
                            onClick={() => toggleCustomDay(idx, dow)}
                            className={cn(
                              'rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer',
                              active
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-card border-border text-muted-foreground'
                            )}
                          >
                            {dn}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <p className="text-xs text-muted-foreground tabular-nums">
            Will schedule approximately <strong>{estimatedTaskCount}</strong> daily task
            occurrences across {startDate} to {endDate}.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setModalOpen(false)}>
            Cancel
          </Button>
          <Button disabled={saving} onClick={() => void handleSaveRoutine()}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingRoutine ? 'Save & Apply to Future Tasks' : 'Save & Generate Month'}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Delete Routine Confirmation */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogHeader>
          <DialogTitle>Delete Routine</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete &ldquo;{deleteTarget?.name}&rdquo;? Past completed tasks
            are always preserved.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 py-2">
          <Checkbox
            id="delete_future_tasks"
            checked={deleteFutureTasks}
            onCheckedChange={setDeleteFutureTasks}
          />
          <Label htmlFor="delete_future_tasks" className="text-xs font-normal cursor-pointer">
            Also remove future uncompleted tasks generated by this routine
          </Label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={saving} onClick={() => void handleDeleteRoutine()}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete Routine
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
