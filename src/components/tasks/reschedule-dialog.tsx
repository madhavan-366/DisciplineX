'use client';

import { useMemo, useState } from 'react';
import { addDays, format } from 'date-fns';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import {
  findConflictingTasks,
  formatTimeDisplay,
  validateTaskTimeRange,
} from '@/lib/scheduling';
import { rescheduleTaskPreservingHistory } from '@/lib/supabase/tasks';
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
import { Checkbox } from '@/components/ui/checkbox';
import type { Task } from '@/types/database';

interface RescheduleDialogProps {
  task: Task | null;
  userId: string;
  existingTasks: Task[];
  timeFormat?: '12h' | '24h';
  onClose: () => void;
  onSaved: () => void;
}

function RescheduleFormBody({
  task,
  userId,
  existingTasks,
  timeFormat,
  onClose,
  onSaved,
}: Omit<RescheduleDialogProps, 'task'> & { task: Task; timeFormat: '12h' | '24h' }) {
  const [newDate, setNewDate] = useState(() =>
    format(addDays(new Date(), 1), 'yyyy-MM-dd')
  );
  const [newStart, setNewStart] = useState(() => task.start_time.slice(0, 5));
  const [newEnd, setNewEnd] = useState(() => task.end_time.slice(0, 5));
  const [crossesMidnight, setCrossesMidnight] = useState(() => task.crosses_midnight);
  const [submitting, setSubmitting] = useState(false);

  const conflicts = useMemo(() => {
    return findConflictingTasks(
      {
        task_date: newDate,
        start_time: newStart,
        end_time: newEnd,
        crosses_midnight: crossesMidnight,
      },
      existingTasks,
      task.id
    );
  }, [task.id, newDate, newStart, newEnd, crossesMidnight, existingTasks]);

  async function handleConfirm() {
    const rangeCheck = validateTaskTimeRange(newStart, newEnd, crossesMidnight);
    if (!rangeCheck.valid) {
      toast.error(rangeCheck.error || 'Invalid time range');
      return;
    }

    setSubmitting(true);
    const supabase = createClient();
    const { error } = await rescheduleTaskPreservingHistory(supabase, userId, task, {
      newDate,
      newStartTime: newStart,
      newEndTime: newEnd,
      crossesMidnight,
    });
    setSubmitting(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success(`Rescheduled "${task.title}" to ${newDate} (history preserved)`);
    onClose();
    onSaved();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Reschedule Task</DialogTitle>
        <DialogDescription>
          Creates a new scheduled slot for &ldquo;{task.title}&rdquo; while preserving the
          historical record on {task.task_date}.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="reschedule_date">New Date</Label>
            <Input
              id="reschedule_date"
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reschedule_start">Start Time</Label>
            <Input
              id="reschedule_start"
              type="time"
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reschedule_end">End Time</Label>
            <Input
              id="reschedule_end"
              type="time"
              value={newEnd}
              onChange={(e) => setNewEnd(e.target.value)}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Checkbox
            id="reschedule_midnight"
            checked={crossesMidnight}
            onCheckedChange={setCrossesMidnight}
          />
          <Label htmlFor="reschedule_midnight" className="text-xs font-normal cursor-pointer">
            Crosses midnight
          </Label>
        </div>

        {conflicts.length > 0 && (
          <div className="rounded-lg border border-warning/50 bg-[#F8EFE0] dark:bg-[#332415] p-3 text-xs text-[#8B5319] dark:text-[#DFAC72] flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Time conflict on {newDate}</p>
              <p>
                Overlaps with {conflicts[0].title} (
                {formatTimeDisplay(conflicts[0].start_time, timeFormat)}–
                {formatTimeDisplay(conflicts[0].end_time, timeFormat)}). Choose a different time if
                unintended.
              </p>
            </div>
          </div>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" disabled={submitting} onClick={() => void handleConfirm()}>
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Confirm Reschedule
        </Button>
      </DialogFooter>
    </>
  );
}

export function RescheduleDialog({
  task,
  userId,
  existingTasks,
  timeFormat = '12h',
  onClose,
  onSaved,
}: RescheduleDialogProps) {
  return (
    <Dialog open={Boolean(task)} onOpenChange={(open) => !open && onClose()}>
      {task && (
        <RescheduleFormBody
          key={task.id}
          task={task}
          userId={userId}
          existingTasks={existingTasks}
          timeFormat={timeFormat}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Dialog>
  );
}
