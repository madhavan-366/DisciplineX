'use client';

import { useEffect, useState, useCallback, useRef, useSyncExternalStore } from 'react';
import { Bell, CheckCheck, Info, AlertTriangle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  formatTimeDisplay,
  getDateStringInTimezone,
  getMinutesInTimezone,
  parseTimeToMinutes,
} from '@/lib/scheduling';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { NotificationItem, Task, UserSettings } from '@/types/database';

interface NotificationCenterProps {
  userId: string;
  settings: UserSettings | null;
}

const emptySubscribe = () => () => {};

export function NotificationCenter({ userId, settings }: NotificationCenterProps) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [permissionOverride, setPermissionOverride] = useState<
    NotificationPermission | 'unsupported' | null
  >(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const detectedPermission = useSyncExternalStore<NotificationPermission | 'unsupported'>(
    emptySubscribe,
    () =>
      typeof window !== 'undefined' && 'Notification' in window
        ? window.Notification.permission
        : 'unsupported',
    () => 'default'
  );
  const permissionState = permissionOverride ?? detectedPermission;

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [open]);

  const evaluateReminders = useCallback(async () => {
    const supabase = createClient();
    const now = new Date();
    const todayStr = getDateStringInTimezone(now, settings?.timezone);
    const nowMins = getMinutesInTimezone(now, settings?.timezone);

    const { data: todayTasks } = await supabase
      .from('tasks')
      .select('*')
      .eq('user_id', userId)
      .eq('task_date', todayStr)
      .eq('is_rescheduled', false);

    const tasks = (todayTasks ?? []) as Task[];
    const toInsert: Array<{
      user_id: string;
      task_id: string | null;
      title: string;
      message: string;
      type: NotificationItem['type'];
      dedup_key: string;
    }> = [];

    const timeFormat = settings?.time_format ?? '12h';

    for (const task of tasks) {
      if (task.status === 'Completed' || task.status === 'Missed') continue;
      const startMins = parseTimeToMinutes(task.start_time);
      const endMins = task.crosses_midnight
        ? parseTimeToMinutes(task.end_time) + 1440
        : parseTimeToMinutes(task.end_time);

      const reminderOffset =
        task.reminder_minutes !== null && task.reminder_minutes !== undefined
          ? task.reminder_minutes
          : settings?.default_reminder_minutes ?? 10;

      const diffToStart = startMins - nowMins;
      if (diffToStart >= 0 && diffToStart <= reminderOffset) {
        toInsert.push({
          user_id: userId,
          task_id: task.id,
          title: `Upcoming: ${task.title}`,
          message: `Starts at ${formatTimeDisplay(task.start_time, timeFormat)} (${task.category}).`,
          type: 'upcoming',
          dedup_key: `upcoming:${task.id}:${todayStr}`,
        });
      }

      if (nowMins > endMins && task.status === 'Not Started') {
        toInsert.push({
          user_id: userId,
          task_id: task.id,
          title: `Overdue: ${task.title}`,
          message: `Scheduled ${formatTimeDisplay(task.start_time, timeFormat)}–${formatTimeDisplay(task.end_time, timeFormat)}. Mark completed, in progress, missed, or reschedule.`,
          type: 'overdue',
          dedup_key: `overdue:${task.id}:${todayStr}`,
        });
      }
    }

    if (settings?.daily_planning_reminder_time) {
      const planMins = parseTimeToMinutes(settings.daily_planning_reminder_time);
      if (nowMins >= planMins && nowMins <= planMins + 60) {
        toInsert.push({
          user_id: userId,
          task_id: null,
          title: 'Morning Planning Check-in',
          message: "Review today's schedule and confirm your 3 Most Important Tasks (MITs).",
          type: 'planning',
          dedup_key: `planning:${todayStr}`,
        });
      }
    }

    if (settings?.evening_review_reminder_time) {
      const eveMins = parseTimeToMinutes(settings.evening_review_reminder_time);
      if (nowMins >= eveMins && nowMins <= eveMins + 120) {
        toInsert.push({
          user_id: userId,
          task_id: null,
          title: 'Evening Accountability Review',
          message: 'Log reasons for any missed tasks and complete your End-of-Day reflection.',
          type: 'evening_review',
          dedup_key: `evening:${todayStr}`,
        });
      }
    }

    if (toInsert.length > 0) {
      const { data: inserted } = await supabase
        .from('notifications')
        .upsert(toInsert, { onConflict: 'user_id,dedup_key', ignoreDuplicates: true })
        .select('*');

      if (
        inserted &&
        inserted.length > 0 &&
        settings?.browser_notifications_enabled &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        for (const item of inserted as NotificationItem[]) {
          new window.Notification(item.title, { body: item.message });
        }
      }
    }

    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(25);
    if (data) {
      setItems(data as NotificationItem[]);
    }
  }, [userId, settings]);

  useEffect(() => {
    const initialTimer = setTimeout(() => {
      void evaluateReminders();
    }, 0);
    const interval = setInterval(() => {
      void evaluateReminders();
    }, 60_000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [evaluateReminders]);

  async function markAllRead() {
    const supabase = createClient();
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  }

  async function markOneRead(id: string) {
    const supabase = createClient();
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  }

  async function requestBrowserPermission() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermissionOverride('unsupported');
      return;
    }
    const result = await window.Notification.requestPermission();
    setPermissionOverride(result);
    if (result === 'granted') {
      const supabase = createClient();
      await supabase
        .from('user_settings')
        .update({ browser_notifications_enabled: true })
        .eq('user_id', userId);
    }
  }

  const unreadCount = items.filter((n) => !n.is_read).length;

  return (
    <div className="relative" ref={containerRef}>
      <Button
        variant="outline"
        size="icon"
        aria-label="Notifications"
        onClick={() => setOpen((v) => !v)}
        className="relative"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </Button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-border bg-card shadow-xl z-50 overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <p className="text-sm font-semibold">Notifications</p>
              <p className="text-xs text-muted-foreground">
                {unreadCount} unread reminder{unreadCount === 1 ? '' : 's'}
              </p>
            </div>
            {unreadCount > 0 && (
              <Button variant="ghost" size="sm" onClick={markAllRead} className="h-7 text-xs">
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </Button>
            )}
          </div>

          {permissionState === 'default' && (
            <div className="border-b border-border bg-secondary/50 px-4 py-3 text-xs space-y-2">
              <div className="flex items-start gap-2">
                <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <p className="text-muted-foreground">
                  Enable browser alerts for upcoming and overdue tasks while DisciplineX is open. Note:
                  standard browser notifications may not fire when the app is closed or your device
                  is suspended.
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={requestBrowserPermission} className="h-7 text-xs">
                Enable Browser Notifications
              </Button>
            </div>
          )}

          {permissionState === 'denied' && (
            <div className="border-b border-border bg-secondary/50 px-4 py-2.5 text-xs text-muted-foreground flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>
                Browser notifications are blocked in your browser settings. In-app reminders remain
                active while DisciplineX is open.
              </span>
            </div>
          )}

          {permissionState === 'unsupported' && (
            <div className="border-b border-border bg-secondary/50 px-4 py-2.5 text-xs text-muted-foreground flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>Browser notifications are not supported in this browser. In-app reminders remain active.</span>
            </div>
          )}

          <div className="max-h-80 overflow-y-auto divide-y divide-border">
            {items.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No notifications yet. Reminders appear automatically before scheduled tasks.
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void markOneRead(item.id)}
                  className={`w-full text-left px-4 py-3 transition-colors hover:bg-accent/50 cursor-pointer ${
                    !item.is_read ? 'bg-secondary/40' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-semibold truncate">{item.title}</span>
                    <Badge
                      variant={
                        item.type === 'overdue'
                          ? 'destructive'
                          : item.type === 'upcoming'
                            ? 'warning'
                            : 'secondary'
                      }
                      className="text-[10px] px-1.5 py-0"
                    >
                      {item.type.replace('_', ' ')}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">{item.message}</p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
