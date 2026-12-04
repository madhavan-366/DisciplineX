'use client';

import { useEffect, useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, Info, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { taskFormSchema } from '@/lib/validations';
import {
  CUSTOM_CATEGORY_PALETTE,
  RECURRENCE_LABELS,
  REMINDER_OPTIONS,
} from '@/lib/constants';
import {
  computeEndTimeFromDuration,
  findConflictingTasks,
  formatTimeDisplay,
  getTaskDurationMinutes,
  toLocalDateString,
} from '@/lib/scheduling';
import { createTasksWithRecurrence, updateExistingTask } from '@/lib/supabase/tasks';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DEFAULT_TASK_CATEGORIES,
  RECURRENCE_RULES,
  TASK_PRIORITIES,
  type Task,
  type TaskCategoryItem,
} from '@/types/database';
import type { z } from 'zod';

type TaskFormValues = z.input<typeof taskFormSchema>;

interface TaskFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  existingTasks: Task[];
  categories?: TaskCategoryItem[];
  editingTask?: Task | null;
  defaultDate?: string;
  defaultReminderMinutes?: number;
  timeFormat?: '12h' | '24h';
  onCategoryCreated?: (category: TaskCategoryItem) => void;
  onSaved: () => void;
}

const DURATION_PRESETS = [30, 45, 60, 90, 120] as const;

export function TaskFormDialog({
  open,
  onOpenChange,
  userId,
  existingTasks,
  categories = [],
  editingTask,
  defaultDate,
  defaultReminderMinutes = 10,
  timeFormat = '12h',
  onCategoryCreated,
  onSaved,
}: TaskFormDialogProps) {
  const [allowOverlap, setAllowOverlap] = useState(false);
  const [localCustomCats, setLocalCustomCats] = useState<string[]>([]);
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);

  const categoryOptions = useMemo(() => {
    const names = new Set<string>(DEFAULT_TASK_CATEGORIES);
    for (const c of categories) names.add(c.name);
    for (const c of localCustomCats) names.add(c);
    if (editingTask?.category) names.add(editingTask.category);
    return Array.from(names);
  }, [categories, localCustomCats, editingTask]);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: {
      title: '',
      description: '',
      task_date: defaultDate || toLocalDateString(),
      start_time: '09:00',
      end_time: '10:00',
      crosses_midnight: false,
      category: 'Personal',
      priority: 'Medium',
      reminder_minutes: String(defaultReminderMinutes),
      recurrence_rule: 'none',
      completion_notes: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      reset({
        title: editingTask.title,
        description: editingTask.description || '',
        task_date: editingTask.task_date,
        start_time: editingTask.start_time.slice(0, 5),
        end_time: editingTask.end_time.slice(0, 5),
        crosses_midnight: editingTask.crosses_midnight,
        category: editingTask.category,
        priority: editingTask.priority,
        reminder_minutes:
          editingTask.reminder_minutes !== null && editingTask.reminder_minutes !== undefined
            ? String(editingTask.reminder_minutes)
            : 'none',
        recurrence_rule: editingTask.recurrence_rule,
        completion_notes: editingTask.completion_notes || '',
      });
    } else {
      reset({
        title: '',
        description: '',
        task_date: defaultDate || toLocalDateString(),
        start_time: '09:00',
        end_time: '10:00',
        crosses_midnight: false,
        category: 'Personal',
        priority: 'Medium',
        reminder_minutes: String(defaultReminderMinutes),
        recurrence_rule: 'none',
        completion_notes: '',
      });
    }
  }, [open, editingTask, defaultDate, defaultReminderMinutes, reset]);

  const [watchDate, watchStart, watchEnd, watchCrossesRaw] = useWatch({
    control,
    name: ['task_date', 'start_time', 'end_time', 'crosses_midnight'],
  });
  const watchCrosses = watchCrossesRaw ?? false;

  const computedDuration = useMemo(() => {
    if (!watchStart || !watchEnd) return 60;
    return getTaskDurationMinutes(watchStart, watchEnd, watchCrosses);
  }, [watchStart, watchEnd, watchCrosses]);

  const conflicts = useMemo(() => {
    if (!watchDate || !watchStart || !watchEnd) return [];
    return findConflictingTasks(
      {
        task_date: watchDate,
        start_time: watchStart,
        end_time: watchEnd,
        crosses_midnight: watchCrosses,
      },
      existingTasks,
      editingTask?.id
    );
  }, [watchDate, watchStart, watchEnd, watchCrosses, existingTasks, editingTask?.id]);

  function applyDurationMinutes(mins: number) {
    if (!watchStart || !Number.isFinite(mins) || mins < 5) return;
    const res = computeEndTimeFromDuration(watchStart, mins);
    setValue('end_time', res.endTime, { shouldValidate: true });
    setValue('crosses_midnight', res.crossesMidnight, { shouldValidate: true });
  }

  async function handleAddCustomCategory() {
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      toast.error('Enter a category name');
      return;
    }
    setAddingCategory(true);
    const supabase = createClient();
    const color =
      CUSTOM_CATEGORY_PALETTE[categoryOptions.length % CUSTOM_CATEGORY_PALETTE.length];
    const { data, error } = await supabase
      .from('task_categories')
      .upsert(
        {
          user_id: userId,
          name: trimmed,
          color_hex: color,
          is_default: false,
        },
        { onConflict: 'user_id,name' }
      )
      .select('*')
      .single();
    setAddingCategory(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    setLocalCustomCats((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setValue('category', trimmed, { shouldValidate: true });
    if (data && onCategoryCreated) onCategoryCreated(data as TaskCategoryItem);
    setNewCategoryName('');
    setShowNewCategory(false);
    toast.success(`Added category "${trimmed}"`);
  }

  async function onSubmit(rawValues: TaskFormValues) {
    if (conflicts.length > 0 && !allowOverlap) {
      toast.error('Resolve the time conflict or confirm overlapping schedule first.');
      return;
    }

    const values = taskFormSchema.parse(rawValues);
    const supabase = createClient();
    const reminderMinutes =
      values.reminder_minutes === 'none' ? null : Number(values.reminder_minutes);

    const payload = {
      title: values.title,
      description: values.description,
      task_date: values.task_date,
      start_time: values.start_time,
      end_time: values.end_time,
      crosses_midnight: values.crosses_midnight,
      category: values.category,
      priority: values.priority,
      reminder_minutes: reminderMinutes,
      recurrence_rule: values.recurrence_rule,
      completion_notes: values.completion_notes,
    };

    if (editingTask) {
      const { error } = await updateExistingTask(
        supabase,
        userId,
        editingTask.id,
        payload,
        Boolean(editingTask.routine_id)
      );
      if (error) {
        toast.error(error);
        return;
      }
      toast.success('Task updated');
    } else {
      const { tasks, error } = await createTasksWithRecurrence(supabase, userId, payload);
      if (error) {
        toast.error(error);
        return;
      }
      toast.success(
        tasks.length > 1
          ? `Created ${tasks.length} recurring task occurrences`
          : 'Task added (starts as Pending)'
      );
    }

    setAllowOverlap(false);
    onOpenChange(false);
    onSaved();
  }

  function handleDialogOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setAllowOverlap(false);
      setShowNewCategory(false);
    }
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogHeader>
        <DialogTitle>{editingTask ? 'Edit Scheduled Task' : 'Add Daily Task'}</DialogTitle>
        <DialogDescription>
          New tasks always start as Pending and are completed only when you manually check them off.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {editingTask?.routine_id && (
          <div className="rounded-lg border border-border bg-secondary/50 px-3 py-2 text-xs text-muted-foreground flex items-start gap-2">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-primary" />
            <span>
              This task came from a Monthly Routine. Saving edits here updates only{' '}
              <strong>{editingTask.task_date}</strong> without changing other routine dates.
            </span>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="title">Task Name *</Label>
          <Input
            id="title"
            placeholder="e.g. Morning Exercise, Reading, Deep Work"
            {...register('title')}
          />
          {errors.title && <p className="text-xs text-destructive">{errors.title.message}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="description">Description (optional)</Label>
          <Textarea
            id="description"
            rows={2}
            placeholder="Optional notes or details for this activity"
            {...register('description')}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="task_date">Date *</Label>
            <Input id="task_date" type="date" {...register('task_date')} />
            {errors.task_date && (
              <p className="text-xs text-destructive">{errors.task_date.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="start_time">Start Time *</Label>
            <Input id="start_time" type="time" {...register('start_time')} />
            {errors.start_time && (
              <p className="text-xs text-destructive">{errors.start_time.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="end_time">End Time *</Label>
            <Input id="end_time" type="time" {...register('end_time')} />
            {errors.end_time && (
              <p className="text-xs text-destructive">{errors.end_time.message}</p>
            )}
          </div>
        </div>

        {/* Quick Duration Selector */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-2">
          <span className="text-xs text-muted-foreground tabular-nums">
            Duration: <strong className="text-foreground">{computedDuration} min</strong>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {DURATION_PRESETS.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => applyDurationMinutes(mins)}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                  computedDuration === mins
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-card border-border hover:bg-accent'
                }`}
              >
                {mins >= 60 ? `${mins / 60}h` : `${mins}m`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Checkbox
            id="crosses_midnight"
            checked={watchCrosses}
            onCheckedChange={(checked) => setValue('crosses_midnight', checked)}
          />
          <Label htmlFor="crosses_midnight" className="text-xs font-normal cursor-pointer">
            Task crosses midnight (ends the next morning)
          </Label>
        </div>

        {conflicts.length > 0 && (
          <div className="rounded-lg border border-warning/50 bg-[#F8EFE0] dark:bg-[#332415] p-3 text-xs space-y-2">
            <div className="flex items-start gap-2 text-[#8B5319] dark:text-[#DFAC72]">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">Schedule Overlap Detected</p>
                <p>This time slot overlaps with:</p>
                <ul className="list-disc list-inside space-y-0.5">
                  {conflicts.map((c) => (
                    <li key={c.id}>
                      <span className="font-medium">{c.title}</span> (
                      {formatTimeDisplay(c.start_time, timeFormat)}–
                      {formatTimeDisplay(c.end_time, timeFormat)})
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Checkbox
                id="allow_overlap"
                checked={allowOverlap}
                onCheckedChange={setAllowOverlap}
              />
              <Label htmlFor="allow_overlap" className="text-xs cursor-pointer">
                I understand and want to keep this overlap
              </Label>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="category">Category</Label>
              <button
                type="button"
                onClick={() => setShowNewCategory((v) => !v)}
                className="text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <Plus className="h-3 w-3" /> Custom
              </button>
            </div>
            <Select id="category" {...register('category')}>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="priority">Priority</Label>
            <Select id="priority" {...register('priority')}>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {showNewCategory && (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/40 p-2.5">
            <Input
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="New category name (e.g. Mindfulness)"
              className="h-8 text-xs"
            />
            <Button
              type="button"
              size="sm"
              disabled={addingCategory}
              onClick={() => void handleAddCustomCategory()}
            >
              {addingCategory && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Add
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="reminder_minutes">Reminder</Label>
            <Select id="reminder_minutes" {...register('reminder_minutes')}>
              {REMINDER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="recurrence_rule">Recurrence</Label>
            <Select
              id="recurrence_rule"
              disabled={Boolean(editingTask)}
              {...register('recurrence_rule')}
            >
              {RECURRENCE_RULES.map((rule) => (
                <option key={rule} value={rule}>
                  {RECURRENCE_LABELS[rule]}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleDialogOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={isSubmitting || (conflicts.length > 0 && !allowOverlap)}
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingTask ? 'Save Changes' : 'Create Task'}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
