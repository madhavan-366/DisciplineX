'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { markTaskMissedWithRecord } from '@/lib/supabase/tasks';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { Task } from '@/types/database';

interface MissedTaskDialogProps {
  task: Task | null;
  userId: string;
  onClose: () => void;
  onSaved: () => void;
  onRequestReschedule?: (task: Task) => void;
}

const QUICK_REASONS = [
  'Underestimated previous task duration',
  'Distracted / procrastination',
  'Unexpected personal/work interruption',
  'Fatigue / low energy',
];

export function MissedTaskDialog({
  task,
  userId,
  onClose,
  onSaved,
  onRequestReschedule,
}: MissedTaskDialogProps) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSave(andReschedule: boolean) {
    if (!task) return;
    if (!reason.trim()) {
      toast.error('Please enter why this task was missed for accountability.');
      return;
    }
    setSubmitting(true);
    const supabase = createClient();
    const { task: updated, error } = await markTaskMissedWithRecord(
      supabase,
      userId,
      task,
      reason
    );
    setSubmitting(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success('Missed reason logged');
    setReason('');
    onClose();
    onSaved();
    if (andReschedule && updated && onRequestReschedule) {
      onRequestReschedule(updated);
    }
  }

  return (
    <Dialog open={Boolean(task)} onOpenChange={(open) => !open && onClose()}>
      <DialogHeader>
        <DialogTitle>Log Missed Task</DialogTitle>
        <DialogDescription>
          Record why &ldquo;{task?.title}&rdquo; was missed. This history helps identify where time
          is being lost.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {QUICK_REASONS.map((qr) => (
            <button
              key={qr}
              type="button"
              onClick={() => setReason(qr)}
              className="rounded-md border border-border bg-secondary px-2.5 py-1 text-xs hover:bg-accent transition-colors cursor-pointer"
            >
              {qr}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="missed_reason">Reason *</Label>
          <Textarea
            id="missed_reason"
            rows={3}
            placeholder="Be honest about what happened..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </div>

      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        {onRequestReschedule && (
          <Button
            type="button"
            variant="secondary"
            disabled={submitting}
            onClick={() => void handleSave(true)}
          >
            Log &amp; Reschedule
          </Button>
        )}
        <Button
          type="button"
          variant="destructive"
          disabled={submitting}
          onClick={() => void handleSave(false)}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Mark Missed
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
