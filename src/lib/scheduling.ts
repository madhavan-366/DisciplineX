import { addDays, differenceInCalendarDays, eachDayOfInterval, format, parseISO } from 'date-fns';
import type {
  DisplayTaskStatus,
  RecurrenceRule,
  RoutineRepeatPattern,
  SubActivityProgress,
  Task,
  TaskSubActivity,
} from '@/types/database';

/**
 * Parses HH:mm or HH:mm:ss into minutes from midnight [0..1439].
 */
export function parseTimeToMinutes(timeStr: string): number {
  const parts = timeStr.split(':');
  const hours = Number(parts[0] ?? 0);
  const minutes = Number(parts[1] ?? 0);
  return hours * 60 + minutes;
}

/**
 * Normalizes a time string to HH:mm.
 */
export function normalizeTimeHHMM(timeStr: string): string {
  const parts = timeStr.split(':');
  const h = String(Number(parts[0] ?? 0)).padStart(2, '0');
  const m = String(Number(parts[1] ?? 0)).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Returns duration in minutes between startTime and endTime.
 * If crossesMidnight is true, endTime is on the following day.
 */
export function getTaskDurationMinutes(
  startTime: string,
  endTime: string,
  crossesMidnight = false
): number {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (crossesMidnight) {
    return 1440 - start + end;
  }
  return Math.max(0, end - start);
}

/**
 * Computes endTime (HH:mm) and crossesMidnight flag from a startTime and duration in minutes.
 */
export function computeEndTimeFromDuration(
  startTime: string,
  durationMinutes: number
): { endTime: string; crossesMidnight: boolean } {
  const safeDur = Math.max(5, Math.min(1439, Math.round(durationMinutes)));
  const startMins = parseTimeToMinutes(startTime);
  const totalMins = startMins + safeDur;
  const crossesMidnight = totalMins >= 1440;
  const wrapped = totalMins % 1440;
  const h = String(Math.floor(wrapped / 60)).padStart(2, '0');
  const m = String(wrapped % 60).padStart(2, '0');
  return { endTime: `${h}:${m}`, crossesMidnight };
}

/**
 * Converts YYYY-MM-DD to UTC epoch minutes at 00:00 UTC so calendar day math
 * is completely immune to host runtime timezone and DST shifts.
 */
export function getUtcCalendarEpochMinutes(dateStr: string): number {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return Math.floor(parseISO(dateStr).getTime() / 60000);
  }
  return Math.floor(Date.UTC(y, m - 1, d) / 60000);
}

/**
 * Returns current time expressed as UTC-calendar epoch minutes in the configured IANA timezone.
 */
export function getNowEpochMinutes(now: Date = new Date(), timezone?: string | null): number {
  const todayStr = getDateStringInTimezone(now, timezone);
  const minsOfDay = getMinutesInTimezone(now, timezone);
  return getUtcCalendarEpochMinutes(todayStr) + minsOfDay;
}

/**
 * Converts a task's date/time into calendar-minute intervals relative to its task_date
 * so cross-midnight overlaps and DST boundaries are handled accurately.
 */
export function getTaskIntervalEpochMinutes(task: {
  task_date: string;
  start_time: string;
  end_time: string;
  crosses_midnight?: boolean;
}): { start: number; end: number } {
  const dayEpochMinutes = getUtcCalendarEpochMinutes(task.task_date);
  const startMin = parseTimeToMinutes(task.start_time);
  const crosses = Boolean(task.crosses_midnight);
  const duration = getTaskDurationMinutes(task.start_time, task.end_time, crosses);
  return {
    start: dayEpochMinutes + startMin,
    end: dayEpochMinutes + startMin + duration,
  };
}

/**
 * Checks whether two tasks have overlapping time intervals.
 * Back-to-back tasks (e.g., 09:00-10:00 and 10:00-11:00) do NOT overlap.
 */
export function doTasksOverlap(
  a: { task_date: string; start_time: string; end_time: string; crosses_midnight?: boolean },
  b: { task_date: string; start_time: string; end_time: string; crosses_midnight?: boolean }
): boolean {
  const intA = getTaskIntervalEpochMinutes(a);
  const intB = getTaskIntervalEpochMinutes(b);
  return intA.start < intB.end && intB.start < intA.end;
}

/**
 * Finds all active (non-missed/non-rescheduled) tasks that conflict with a candidate time slot.
 */
export function findConflictingTasks(
  candidate: {
    task_date: string;
    start_time: string;
    end_time: string;
    crosses_midnight?: boolean;
  },
  existingTasks: Task[],
  excludeTaskId?: string
): Task[] {
  return existingTasks.filter((t) => {
    if (excludeTaskId && t.id === excludeTaskId) return false;
    if (t.is_rescheduled || t.status === 'Missed') return false;
    return doTasksOverlap(candidate, t);
  });
}

/**
 * Validates that a task's time range is valid (duration > 0, and if not crossing midnight end > start).
 */
export function validateTaskTimeRange(
  startTime: string,
  endTime: string,
  crossesMidnight: boolean
): { valid: boolean; error?: string } {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (!crossesMidnight && end <= start) {
    return {
      valid: false,
      error: 'End time must be after start time (or enable "Crosses midnight").',
    };
  }
  if (crossesMidnight && end > start) {
    return {
      valid: false,
      error: 'For a task crossing midnight, end time must be on or before start time.',
    };
  }
  const duration = getTaskDurationMinutes(startTime, endTime, crossesMidnight);
  if (duration <= 0) {
    return { valid: false, error: 'Task duration must be greater than 0 minutes.' };
  }
  return { valid: true };
}

/**
 * Generates YYYY-MM-DD occurrence dates for a recurrence rule starting at startDate.
 */
export function generateRecurrenceDates(
  startDate: string,
  rule: RecurrenceRule,
  horizonDays = 30
): string[] {
  const base = parseISO(startDate);
  if (rule === 'none') {
    return [format(base, 'yyyy-MM-dd')];
  }
  const dates: string[] = [];
  for (let offset = 0; offset < horizonDays; offset++) {
    const d = addDays(base, offset);
    const dayOfWeek = d.getDay();
    if (rule === 'daily') {
      dates.push(format(d, 'yyyy-MM-dd'));
    } else if (rule === 'weekdays') {
      if (dayOfWeek >= 1 && dayOfWeek <= 5) {
        dates.push(format(d, 'yyyy-MM-dd'));
      }
    } else if (rule === 'weekends') {
      if (dayOfWeek === 0 || dayOfWeek === 6) {
        dates.push(format(d, 'yyyy-MM-dd'));
      }
    } else if (rule === 'weekly') {
      if (offset % 7 === 0) {
        dates.push(format(d, 'yyyy-MM-dd'));
      }
    }
  }
  return dates;
}

/**
 * Generates exact YYYY-MM-DD dates in [startDate, endDate] for a monthly routine activity,
 * optionally excluding skippedDates.
 */
export function generateRoutineDatesForActivity(
  startDate: string,
  endDate: string,
  repeatPattern: RoutineRepeatPattern,
  repeatDays: number[],
  skippedDates: string[] = []
): string[] {
  const start = parseISO(startDate);
  const end = parseISO(endDate);
  if (end < start) return [];

  const days = eachDayOfInterval({ start, end });
  const customSet = new Set(repeatDays);
  const skippedSet = new Set(skippedDates);

  return days
    .filter((d) => {
      const dateStr = format(d, 'yyyy-MM-dd');
      if (skippedSet.has(dateStr)) return false;
      const dow = d.getDay(); // 0=Sun..6=Sat
      if (repeatPattern === 'daily') return true;
      if (repeatPattern === 'weekdays') return dow >= 1 && dow <= 5;
      if (repeatPattern === 'weekends') return dow === 0 || dow === 6;
      return customSet.has(dow);
    })
    .map((d) => format(d, 'yyyy-MM-dd'));
}

/**
 * Computes sub-activity completion progress without affecting parent main activity status.
 */
export function computeSubActivityProgress(
  subActivities: Array<Pick<TaskSubActivity, 'is_completed'>>
): SubActivityProgress {
  const total = subActivities.length;
  if (total === 0) {
    return { completed: 0, total: 0, percentage: 0 };
  }
  const completed = subActivities.filter((s) => s.is_completed).length;
  return {
    completed,
    total,
    percentage: Math.round((completed / total) * 100),
  };
}

/**
 * Formats integer minutes into a concise duration label (e.g., "90 min" or "1h 30m").
 */
export function formatMinutesLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * Formats HH:mm or HH:mm:ss to 12h or 24h display string.
 */
export function formatTimeDisplay(timeStr: string, timeFormat: '12h' | '24h' = '12h'): string {
  const parts = timeStr.split(':');
  const h = Number(parts[0] ?? 0);
  const m = Number(parts[1] ?? 0);
  if (timeFormat === '24h') {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Formats seconds into a readable duration string (e.g., "1h 25m" or "42m").
 */
export function formatDurationSeconds(totalSeconds: number): string {
  const mins = Math.round(totalSeconds / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * Returns YYYY-MM-DD in the specified IANA timezone, safely falling back to local date.
 */
export function getDateStringInTimezone(
  date: Date = new Date(),
  timezone?: string | null
): string {
  if (!timezone) return format(date, 'yyyy-MM-dd');
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Invalid timezone string: fall back to local
  }
  return format(date, 'yyyy-MM-dd');
}

/**
 * Returns minutes from midnight [0..1439] in the specified IANA timezone, or local time.
 */
export function getMinutesInTimezone(
  date: Date = new Date(),
  timezone?: string | null
): number {
  if (!timezone) return date.getHours() * 60 + date.getMinutes();
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? date.getHours()) % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? date.getMinutes());
    return h * 60 + m;
  } catch {
    return date.getHours() * 60 + date.getMinutes();
  }
}

/**
 * Formats a Date object as a live clock string in the configured timezone and 12h/24h format.
 */
export function formatClockInTimezone(
  date: Date,
  timeFormat: '12h' | '24h' = '12h',
  timezone?: string | null
): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || undefined,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: timeFormat === '12h',
    }).format(date);
  } catch {
    return format(date, timeFormat === '24h' ? 'HH:mm:ss' : 'hh:mm:ss a');
  }
}

/**
 * Derives display status ('Pending' | 'Completed' | 'Missed') from task state and current time.
 * Rules:
 * - Only tasks explicitly marked 'Completed' by the user return 'Completed'.
 * - Passing the scheduled end time NEVER auto-completes a task; it displays as 'Missed' while remaining unchecked.
 */
export function getDisplayTaskStatus(
  task: Task,
  now: Date = new Date(),
  timezone?: string | null
): DisplayTaskStatus {
  if (task.status === 'Completed') return 'Completed';
  if (task.status === 'Missed') return 'Missed';

  const nowEpochMins = getNowEpochMinutes(now, timezone);
  const interval = getTaskIntervalEpochMinutes(task);
  if (nowEpochMins > interval.end) {
    return 'Missed';
  }
  return 'Pending';
}

/**
 * Determines what the user should do right now based on configured timezone time and today's tasks.
 */
export function determineCurrentOrNextTask(
  tasks: Task[],
  now: Date,
  timezone?: string | null
): {
  currentTask: Task | null;
  nextTask: Task | null;
  mode: 'active' | 'upcoming' | 'empty';
} {
  const todayStr = getDateStringInTimezone(now, timezone);
  const yesterdayStr = format(addDays(parseISO(todayStr), -1), 'yyyy-MM-dd');
  const nowEpochMins = getNowEpochMinutes(now, timezone);

  const relevant = tasks
    .filter(
      (t) =>
        (t.task_date === todayStr || (t.task_date === yesterdayStr && t.crosses_midnight)) &&
        !t.is_rescheduled
    )
    .sort((a, b) => getTaskIntervalEpochMinutes(a).start - getTaskIntervalEpochMinutes(b).start);

  const activeTimeTask = relevant.find((t) => {
    if (t.status === 'Completed' || t.status === 'Missed') return false;
    const interval = getTaskIntervalEpochMinutes(t);
    return nowEpochMins >= interval.start && nowEpochMins < interval.end;
  });

  const manualInProgress = relevant.find((t) => t.status === 'In Progress');
  const currentTask = activeTimeTask ?? manualInProgress ?? null;

  const nextTask =
    relevant.find((t) => {
      if (currentTask && t.id === currentTask.id) return false;
      if (t.status === 'Completed' || t.status === 'Missed') return false;
      const interval = getTaskIntervalEpochMinutes(t);
      return interval.start > nowEpochMins;
    }) ?? null;

  if (currentTask) {
    return { currentTask, nextTask, mode: 'active' };
  }
  if (nextTask) {
    return { currentTask: null, nextTask, mode: 'upcoming' };
  }
  return { currentTask: null, nextTask: null, mode: 'empty' };
}

/**
 * Calculates calendar days remaining from local today (YYYY-MM-DD) to targetDate (YYYY-MM-DD).
 */
export function getCountdownDays(targetDate: string | null, todayStr: string): number | null {
  if (!targetDate) return null;
  return differenceInCalendarDays(parseISO(targetDate), parseISO(todayStr));
}

/**
 * Returns local YYYY-MM-DD string for a Date object.
 */
export function toLocalDateString(date: Date = new Date()): string {
  return format(date, 'yyyy-MM-dd');
}
