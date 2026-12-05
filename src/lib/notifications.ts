import {
  formatTimeDisplay,
  getDateStringInTimezone,
  getMinutesInTimezone,
  getNowEpochMinutes,
  getTaskIntervalEpochMinutes,
  parseTimeToMinutes,
} from '@/lib/scheduling';
import type { NotificationItem, Task, UserSettings } from '@/types/database';

export interface NotificationInsertPayload {
  user_id: string;
  task_id: string | null;
  title: string;
  message: string;
  type: NotificationItem['type'];
  dedup_key: string;
}

/**
 * Evaluates upcoming, overdue, planning, and evening review reminders for a user's active tasks.
 * Respects configured timezone, crosses_midnight tasks, and explicit "No reminder" (null).
 */
export function buildPendingReminderNotifications(params: {
  userId: string;
  tasks: Task[];
  settings: UserSettings | null;
  now?: Date;
}): NotificationInsertPayload[] {
  const now = params.now ?? new Date();
  const timezone = params.settings?.timezone ?? null;
  const timeFormat = params.settings?.time_format ?? '12h';
  const todayStr = getDateStringInTimezone(now, timezone);
  const nowMins = getMinutesInTimezone(now, timezone);
  const nowEpochMins = getNowEpochMinutes(now, timezone);

  const toInsert: NotificationInsertPayload[] = [];

  for (const task of params.tasks) {
    if (task.is_rescheduled) continue;
    if (task.status === 'Completed' || task.status === 'Missed') continue;
    if (task.task_date !== todayStr && !task.crosses_midnight) continue;

    const interval = getTaskIntervalEpochMinutes(task);

    // Only fire upcoming reminder if task.reminder_minutes is NOT explicitly null ("No reminder")
    const reminderOffset =
      task.reminder_minutes === null
        ? null
        : typeof task.reminder_minutes === 'number'
          ? task.reminder_minutes
          : params.settings?.default_reminder_minutes ?? 10;

    if (reminderOffset !== null) {
      const diffToStart = interval.start - nowEpochMins;
      if (diffToStart >= 0 && diffToStart <= reminderOffset) {
        toInsert.push({
          user_id: params.userId,
          task_id: task.id,
          title: `Upcoming: ${task.title}`,
          message: `Starts at ${formatTimeDisplay(task.start_time, timeFormat)} (${task.category}).`,
          type: 'upcoming',
          dedup_key: `upcoming:${task.id}:${task.task_date}`,
        });
      }
    }

    if (nowEpochMins > interval.end) {
      toInsert.push({
        user_id: params.userId,
        task_id: task.id,
        title: `Overdue: ${task.title}`,
        message: `Scheduled ${formatTimeDisplay(task.start_time, timeFormat)}–${formatTimeDisplay(task.end_time, timeFormat)}. Mark completed, missed, or reschedule.`,
        type: 'overdue',
        dedup_key: `overdue:${task.id}:${task.task_date}`,
      });
    }
  }

  if (params.settings?.daily_planning_reminder_time) {
    const planMins = parseTimeToMinutes(params.settings.daily_planning_reminder_time);
    if (nowMins >= planMins && nowMins <= planMins + 60) {
      toInsert.push({
        user_id: params.userId,
        task_id: null,
        title: 'Morning Planning Check-in',
        message: "Review today's schedule and confirm your 3 Most Important Tasks (MITs).",
        type: 'planning',
        dedup_key: `planning:${todayStr}`,
      });
    }
  }

  if (params.settings?.evening_review_reminder_time) {
    const eveMins = parseTimeToMinutes(params.settings.evening_review_reminder_time);
    if (nowMins >= eveMins && nowMins <= eveMins + 120) {
      toInsert.push({
        user_id: params.userId,
        task_id: null,
        title: 'Evening Accountability Review',
        message: 'Log reasons for any missed tasks and complete your End-of-Day reflection.',
        type: 'evening_review',
        dedup_key: `evening:${todayStr}`,
      });
    }
  }

  return toInsert;
}
