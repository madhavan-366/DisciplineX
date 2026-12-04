'use client';

import { useEffect, useState } from 'react';
import { getCategoryStyle, PRIORITY_STYLES } from '@/lib/constants';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { DisplayTaskStatus, Task, TaskCategory, TaskPriority } from '@/types/database';

export function CategoryBadge({ category }: { category: TaskCategory }) {
  const style = getCategoryStyle(category);
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium',
        style.bg,
        style.text
      )}
    >
      {category}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium',
        PRIORITY_STYLES[priority]
      )}
    >
      {priority}
    </span>
  );
}

export function StatusBadge({ status }: { status: DisplayTaskStatus }) {
  const variant =
    status === 'Completed'
      ? 'success'
      : status === 'Missed'
        ? 'destructive'
        : 'secondary';
  return <Badge variant={variant}>{status}</Badge>;
}

export function LiveTaskTimer({ task }: { task: Task }) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (!task.timer_started_at) return;
    const init = setTimeout(() => setNowMs(Date.now()), 0);
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      clearTimeout(init);
      clearInterval(id);
    };
  }, [task.timer_started_at]);

  const base = task.accumulated_seconds ?? 0;
  const elapsed =
    task.timer_started_at && nowMs !== null
      ? Math.max(0, Math.floor((nowMs - new Date(task.timer_started_at).getTime()) / 1000))
      : 0;
  const seconds = base + elapsed;

  if (seconds === 0 && !task.timer_started_at) return null;

  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const formatted =
    h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] tabular-nums',
        task.timer_started_at
          ? 'bg-primary/15 text-primary font-semibold'
          : 'bg-secondary text-muted-foreground'
      )}
    >
      {task.timer_started_at && (
        <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
      )}
      {formatted}
    </span>
  );
}
