'use client';

import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  ListChecks,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import {
  computeSubActivityProgress,
  formatMinutesLabel,
  formatTimeDisplay,
  getDisplayTaskStatus,
  getTaskDurationMinutes,
} from '@/lib/scheduling';
import { PLACEMENT_STUDY_TOPIC_PRESETS } from '@/lib/master-schedule-dec2026';
import {
  addTaskSubActivity,
  deleteTaskSubActivity,
  reorderTaskSubActivities,
  toggleTaskSubActivityCompletion,
  updateTaskSubActivity,
} from '@/lib/supabase/sub-activities';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  CategoryBadge,
  LiveTaskTimer,
  PriorityBadge,
  StatusBadge,
} from '@/components/tasks/task-status-badge';
import { cn } from '@/lib/utils';
import type { Task, TaskSubActivity } from '@/types/database';

interface MainActivityCardProps {
  task: Task;
  subActivities: TaskSubActivity[];
  userId: string;
  now: Date;
  timezone?: string | null;
  timeFormat?: '12h' | '24h';
  compact?: boolean;
  defaultExpanded?: boolean;
  showTimerActions?: boolean;
  showRescheduleAction?: boolean;
  onToggleMainTask: (task: Task, checked: boolean) => void | Promise<void>;
  onStartPauseTimer?: (task: Task) => void | Promise<void>;
  onReschedule?: (task: Task) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onSubActivitiesChanged: (
    taskId: string,
    nextSubs: TaskSubActivity[],
    isStructuralEdit?: boolean
  ) => void;
}

export function MainActivityCard({
  task,
  subActivities,
  userId,
  now,
  timezone = null,
  timeFormat = '12h',
  compact = false,
  defaultExpanded = false,
  showTimerActions = true,
  showRescheduleAction = false,
  onToggleMainTask,
  onStartPauseTimer,
  onReschedule,
  onEditTask,
  onDeleteTask,
  onSubActivitiesChanged,
}: MainActivityCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  // Add new sub-activity inline state
  const [addingSub, setAddingSub] = useState(false);
  const [newSubTitle, setNewSubTitle] = useState('');
  const [newSubDuration, setNewSubDuration] = useState('');
  const [newSubNotes, setNewSubNotes] = useState('');
  const [savingNewSub, setSavingNewSub] = useState(false);

  // Edit existing sub-activity inline state
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [editSubTitle, setEditSubTitle] = useState('');
  const [editSubDuration, setEditSubDuration] = useState('');
  const [editSubNotes, setEditSubNotes] = useState('');
  const [savingEditSub, setSavingEditSub] = useState(false);

  const orderedSubs = useMemo(
    () => [...subActivities].sort((a, b) => a.sort_order - b.sort_order),
    [subActivities]
  );

  const progress = useMemo(() => computeSubActivityProgress(orderedSubs), [orderedSubs]);
  const displayStatus = getDisplayTaskStatus(task, now, timezone);
  const isCompleted = displayStatus === 'Completed';
  const isMissed = displayStatus === 'Missed';
  const durationMins = getTaskDurationMinutes(
    task.start_time,
    task.end_time,
    task.crosses_midnight
  );

  async function handleToggleSub(sub: TaskSubActivity, checked: boolean) {
    // Optimistic update (ONLY updates sub-activity; NEVER auto-completes main task)
    const optimistic = orderedSubs.map((s) =>
      s.id === sub.id
        ? {
            ...s,
            is_completed: checked,
            completed_at: checked ? new Date().toISOString() : null,
          }
        : s
    );
    onSubActivitiesChanged(task.id, optimistic);

    const supabase = createClient();
    const { subActivity, error } = await toggleTaskSubActivityCompletion(
      supabase,
      userId,
      sub.id,
      checked
    );
    if (error || !subActivity) {
      toast.error(error ?? 'Failed to update sub-activity');
      onSubActivitiesChanged(task.id, orderedSubs);
      return;
    }

    onSubActivitiesChanged(
      task.id,
      orderedSubs.map((s) => (s.id === sub.id ? subActivity : s)),
      true
    );
  }

  async function handleAddSubActivity(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newSubTitle.trim();
    if (!trimmed) {
      toast.error('Sub-activity name is required');
      return;
    }

    const parsedDur = newSubDuration.trim() ? Number(newSubDuration) : null;
    if (parsedDur !== null && (!Number.isFinite(parsedDur) || parsedDur < 1)) {
      toast.error('Duration must be at least 1 minute');
      return;
    }

    setSavingNewSub(true);
    const supabase = createClient();
    const nextOrder =
      orderedSubs.length > 0
        ? Math.max(...orderedSubs.map((s) => s.sort_order)) + 1
        : 1;

    const { subActivity, error } = await addTaskSubActivity(
      supabase,
      userId,
      task.id,
      {
        title: trimmed,
        duration_minutes: parsedDur,
        notes: newSubNotes.trim() || null,
      },
      nextOrder
    );
    setSavingNewSub(false);

    if (error || !subActivity) {
      toast.error(error ?? 'Failed to add sub-activity');
      return;
    }

    onSubActivitiesChanged(task.id, [...orderedSubs, subActivity], true);
    setNewSubTitle('');
    setNewSubDuration('');
    setNewSubNotes('');
    setAddingSub(false);
    toast.success(`Added "${subActivity.title}"`);
  }

  function startEditingSub(sub: TaskSubActivity) {
    setEditingSubId(sub.id);
    setEditSubTitle(sub.title);
    setEditSubDuration(sub.duration_minutes ? String(sub.duration_minutes) : '');
    setEditSubNotes(sub.notes ?? '');
  }

  async function handleSaveEditSub(sub: TaskSubActivity) {
    const trimmed = editSubTitle.trim();
    if (!trimmed) {
      toast.error('Sub-activity name is required');
      return;
    }
    const parsedDur = editSubDuration.trim() ? Number(editSubDuration) : null;
    if (parsedDur !== null && (!Number.isFinite(parsedDur) || parsedDur < 1)) {
      toast.error('Duration must be at least 1 minute');
      return;
    }

    setSavingEditSub(true);
    const supabase = createClient();
    const { subActivity, error } = await updateTaskSubActivity(
      supabase,
      userId,
      sub.id,
      task.id,
      {
        title: trimmed,
        duration_minutes: parsedDur,
        notes: editSubNotes.trim() || null,
      }
    );
    setSavingEditSub(false);

    if (error || !subActivity) {
      toast.error(error ?? 'Failed to update sub-activity');
      return;
    }

    onSubActivitiesChanged(
      task.id,
      orderedSubs.map((s) => (s.id === sub.id ? subActivity : s)),
      true
    );
    setEditingSubId(null);
    toast.success('Sub-activity updated');
  }

  async function handleDeleteSub(sub: TaskSubActivity) {
    const remaining = orderedSubs.filter((s) => s.id !== sub.id);
    onSubActivitiesChanged(task.id, remaining);

    const supabase = createClient();
    const { error } = await deleteTaskSubActivity(supabase, userId, sub.id, task.id);
    if (error) {
      toast.error(error);
      onSubActivitiesChanged(task.id, orderedSubs);
      return;
    }
    onSubActivitiesChanged(task.id, remaining, true);
    toast.success(`Removed "${sub.title}"`);
  }

  async function handleMoveSub(index: number, direction: -1 | 1) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= orderedSubs.length) return;

    const reordered = [...orderedSubs];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    const normalized = reordered.map((s, i) => ({ ...s, sort_order: i + 1 }));
    onSubActivitiesChanged(task.id, normalized);

    const supabase = createClient();
    const { error } = await reorderTaskSubActivities(
      supabase,
      userId,
      task.id,
      normalized.map((s) => s.id)
    );
    if (error) {
      toast.error(error);
      onSubActivitiesChanged(task.id, orderedSubs);
      return;
    }
    onSubActivitiesChanged(task.id, normalized, true);
  }

  return (
    <div
      className={cn(
        'rounded-xl border transition-colors',
        isCompleted
          ? 'border-border/70 bg-background/60 opacity-90'
          : isMissed
            ? 'border-destructive/35 bg-destructive/5'
            : 'border-border bg-card'
      )}
    >
      {/* Main Activity Header */}
      <div
        className={cn(
          'flex flex-col gap-3',
          compact ? 'p-3' : 'p-3.5 sm:p-4 sm:flex-row sm:items-start sm:justify-between'
        )}
      >
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="pt-0.5">
            <Checkbox
              checked={isCompleted}
              onCheckedChange={(checked) => void onToggleMainTask(task, checked)}
              aria-label={`Mark main activity "${task.title}" completed`}
            />
          </div>

          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                {formatTimeDisplay(task.start_time, timeFormat)} –{' '}
                {formatTimeDisplay(task.end_time, timeFormat)} ({formatMinutesLabel(durationMins)})
                {task.crosses_midnight ? ' +1d' : ''}
              </span>
              <StatusBadge status={displayStatus} />
              {task.routine_id && (
                <span className="text-[10px] rounded bg-secondary px-1.5 py-0.5 text-muted-foreground">
                  {task.is_routine_exception ? 'Routine (Edited)' : 'Routine'}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <h3
                className={cn(
                  'font-semibold leading-snug',
                  compact ? 'text-sm' : 'text-sm sm:text-base',
                  isCompleted && 'line-through text-muted-foreground'
                )}
              >
                {task.title}
              </h3>
              {orderedSubs.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground tabular-nums">
                  <ListChecks className="h-3 w-3 text-primary" />
                  {progress.completed}/{progress.total} ({progress.percentage}%)
                </span>
              )}
            </div>

            {task.description && (
              <p className="text-xs text-muted-foreground">{task.description}</p>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <CategoryBadge category={task.category} />
              <PriorityBadge priority={task.priority} />
              <LiveTaskTimer task={task} />
            </div>

            {orderedSubs.length > 0 && !expanded && (
              <div className="pt-1 max-w-xs">
                <Progress value={progress.percentage} className="h-1.5" />
              </div>
            )}
          </div>
        </div>

        {/* Main Activity Action Controls */}
        <div
          className={cn(
            'flex items-center gap-1 shrink-0',
            compact ? 'justify-between pl-7' : 'pl-7 sm:pl-0'
          )}
        >
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-label={
              expanded
                ? `Collapse sub-activities for ${task.title}`
                : `Expand sub-activities for ${task.title}`
            }
            className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            {orderedSubs.length > 0 ? (
              <span>{expanded ? 'Hide steps' : `${orderedSubs.length} steps`}</span>
            ) : (
              <span>{expanded ? 'Hide' : 'Sub-tasks'}</span>
            )}
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </Button>

          <div className="flex items-center gap-1">
            {showTimerActions && !isCompleted && onStartPauseTimer && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void onStartPauseTimer(task)}
                className="h-8"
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
            {showRescheduleAction && !isCompleted && onReschedule && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                title="Reschedule"
                aria-label={`Reschedule ${task.title}`}
                onClick={() => onReschedule(task)}
                className="h-8 w-8"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Edit ${task.title}`}
              onClick={() => onEditTask(task)}
              className="h-8 w-8"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Delete ${task.title}`}
              onClick={() => onDeleteTask(task)}
              className="h-8 w-8 text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Expandable Sub-Activities Panel */}
      {expanded && (
        <div className="border-t border-border bg-secondary/25 px-3.5 py-3 sm:px-4 space-y-3 rounded-b-xl">
          {task.completion_notes && (
            <div className="rounded-lg border border-border/80 bg-card/80 px-3 py-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Notes: </span>
              {task.completion_notes}
            </div>
          )}

          {/* Sub-activity progress header */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground tabular-nums">
                {orderedSubs.length === 0
                  ? 'No sub-activities yet'
                  : `Progress: ${progress.completed}/${progress.total} completed (${progress.percentage}%)`}
              </span>
              {!addingSub && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => setAddingSub(true)}
                >
                  <Plus className="h-3 w-3" /> Add Sub-Activity
                </Button>
              )}
            </div>
            {orderedSubs.length > 0 && (
              <Progress value={progress.percentage} className="h-1.5" />
            )}
          </div>

          {/* Sub-activities list */}
          {orderedSubs.length > 0 && (
            <div className="space-y-1.5">
              {orderedSubs.map((sub, idx) => {
                const isEditingThis = editingSubId === sub.id;

                if (isEditingThis) {
                  return (
                    <div
                      key={sub.id}
                      className="rounded-lg border border-primary/40 bg-card p-2.5 space-y-2"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <Input
                          value={editSubTitle}
                          onChange={(e) => setEditSubTitle(e.target.value)}
                          placeholder="Sub-activity name"
                          className="sm:col-span-2 h-8 text-xs"
                        />
                        <Input
                          type="number"
                          min={1}
                          max={1440}
                          value={editSubDuration}
                          onChange={(e) => setEditSubDuration(e.target.value)}
                          placeholder="Duration (min)"
                          className="h-8 text-xs"
                        />
                      </div>
                      <Input
                        value={editSubNotes}
                        onChange={(e) => setEditSubNotes(e.target.value)}
                        placeholder="Optional notes or instructions..."
                        className="h-8 text-xs"
                      />
                      <div className="flex justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs"
                          onClick={() => setEditingSubId(null)}
                        >
                          <X className="h-3 w-3" /> Cancel
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 text-xs"
                          disabled={savingEditSub}
                          onClick={() => void handleSaveEditSub(sub)}
                        >
                          {savingEditSub ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Check className="h-3 w-3" />
                          )}
                          Save
                        </Button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={sub.id}
                    className={cn(
                      'rounded-lg border border-border/80 bg-card px-3 py-2 flex items-start justify-between gap-2 transition-colors',
                      sub.is_completed && 'bg-background/50 opacity-80'
                    )}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div className="pt-0.5">
                        <Checkbox
                          checked={sub.is_completed}
                          onCheckedChange={(checked) => void handleToggleSub(sub, checked)}
                          aria-label={`Mark sub-activity "${sub.title}" completed`}
                        />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              'text-xs sm:text-sm font-medium',
                              sub.is_completed && 'line-through text-muted-foreground'
                            )}
                          >
                            {sub.title}
                          </span>
                          {sub.duration_minutes && (
                            <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground tabular-nums">
                              {sub.duration_minutes}m
                            </span>
                          )}
                        </div>
                        {sub.notes && (
                          <p className="text-[11px] text-muted-foreground leading-snug">
                            {sub.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        disabled={idx === 0}
                        aria-label={`Move "${sub.title}" up`}
                        onClick={() => void handleMoveSub(idx, -1)}
                      >
                        <ArrowUp className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        disabled={idx === orderedSubs.length - 1}
                        aria-label={`Move "${sub.title}" down`}
                        onClick={() => void handleMoveSub(idx, 1)}
                      >
                        <ArrowDown className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        aria-label={`Edit sub-activity "${sub.title}"`}
                        onClick={() => startEditingSub(sub)}
                      >
                        <Edit3 className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-destructive"
                        aria-label={`Delete sub-activity "${sub.title}"`}
                        onClick={() => void handleDeleteSub(sub)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Inline Add Sub-Activity Form */}
          {addingSub && (
            <form
              onSubmit={(e) => void handleAddSubActivity(e)}
              className="rounded-lg border border-primary/40 bg-card p-2.5 space-y-2"
            >
              {(task.title.toLowerCase().includes('placement') ||
                task.title.toLowerCase().includes('communication') ||
                task.title.toLowerCase().includes('job application') ||
                task.category === 'Learning' ||
                task.category === 'Projects' ||
                task.category === 'Work') && (
                <div className="space-y-1">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Quick-pick study topic for {task.task_date}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {PLACEMENT_STUDY_TOPIC_PRESETS.map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        onClick={() => setNewSubTitle(topic)}
                        className={cn(
                          'rounded-md border px-2 py-0.5 text-[11px] transition-colors cursor-pointer',
                          newSubTitle === topic
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-secondary/60 border-border text-foreground hover:bg-accent'
                        )}
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input
                  value={newSubTitle}
                  onChange={(e) => setNewSubTitle(e.target.value)}
                  placeholder="Sub-activity name (e.g. Dumbbell workout)"
                  className="sm:col-span-2 h-8 text-xs"
                  autoFocus
                />
                <Input
                  type="number"
                  min={1}
                  max={1440}
                  value={newSubDuration}
                  onChange={(e) => setNewSubDuration(e.target.value)}
                  placeholder="Duration (min, opt.)"
                  className="h-8 text-xs"
                />
              </div>
              <Input
                value={newSubNotes}
                onChange={(e) => setNewSubNotes(e.target.value)}
                placeholder="Notes or instructions (optional)..."
                className="h-8 text-xs"
              />
              <div className="flex justify-end gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={() => {
                    setAddingSub(false);
                    setNewSubTitle('');
                    setNewSubDuration('');
                    setNewSubNotes('');
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="h-7 text-xs" disabled={savingNewSub}>
                  {savingNewSub && <Loader2 className="h-3 w-3 animate-spin" />}
                  Add Step
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
