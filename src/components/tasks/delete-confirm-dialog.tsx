'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { deleteTaskById } from '@/lib/supabase/tasks';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { Task } from '@/types/database';

interface DeleteConfirmDialogProps {
  task: Task | null;
  userId: string;
  onClose: () => void;
  onDeleted: () => void;
}

export function DeleteConfirmDialog({
  task,
  userId,
  onClose,
  onDeleted,
}: DeleteConfirmDialogProps) {
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (!task) return;
    setDeleting(true);
    const supabase = createClient();
    const { error } = await deleteTaskById(supabase, userId, task.id);
    setDeleting(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success('Task deleted');
    onClose();
    onDeleted();
  }

  return (
    <Dialog open={Boolean(task)} onOpenChange={(open) => !open && onClose()}>
      <DialogHeader>
        <DialogTitle>Delete Task</DialogTitle>
        <DialogDescription>
          Are you sure you want to permanently delete &ldquo;{task?.title}&rdquo;? This action cannot
          be undone.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={deleting}
          onClick={() => void handleDelete()}
        >
          {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
          Delete Task
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
