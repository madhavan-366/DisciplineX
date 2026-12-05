export const DEFAULT_TASK_CATEGORIES = [
  'Personal',
  'Learning',
  'Health & Fitness',
  'Work',
  'Projects',
  'Reading',
  'Other',
] as const;

export type TaskCategory = string;

export const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = [
  'Not Started',
  'In Progress',
  'Completed',
  'Missed',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export type DisplayTaskStatus = 'Pending' | 'Completed' | 'Missed';

export const RECURRENCE_RULES = [
  'none',
  'daily',
  'weekdays',
  'weekends',
  'weekly',
] as const;
export type RecurrenceRule = (typeof RECURRENCE_RULES)[number];

export const ROUTINE_REPEAT_PATTERNS = [
  'daily',
  'weekdays',
  'weekends',
  'custom',
] as const;
export type RoutineRepeatPattern = (typeof ROUTINE_REPEAT_PATTERNS)[number];

export interface Profile {
  id: string;
  full_name: string;
  college_name: string | null;
  target_placement_date: string | null;
  college_completion_date: string | null;
  daily_wake_time: string;
  daily_sleep_time: string;
  preferred_daily_study_hours: number;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserSettings {
  user_id: string;
  theme: 'light' | 'dark' | 'system';
  time_format: '12h' | '24h';
  timezone: string;
  default_reminder_minutes: number;
  browser_notifications_enabled: boolean;
  daily_planning_reminder_time: string | null;
  evening_review_reminder_time: string | null;
  daily_working_hours: number;
  created_at: string;
  updated_at: string;
}

export interface TaskCategoryItem {
  id: string;
  user_id: string;
  name: string;
  color_hex: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  task_date: string;
  start_time: string;
  end_time: string;
  crosses_midnight: boolean;
  category: TaskCategory;
  priority: TaskPriority;
  status: TaskStatus;
  reminder_minutes: number | null;
  recurrence_rule: RecurrenceRule;
  recurrence_group_id: string | null;
  routine_id: string | null;
  routine_activity_id: string | null;
  is_routine_exception: boolean;
  completion_notes: string | null;
  missed_reason: string | null;
  rescheduled_from_id: string | null;
  rescheduled_to_date: string | null;
  is_rescheduled: boolean;
  timer_started_at: string | null;
  accumulated_seconds: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Routine {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  start_date: string;
  end_date: string;
  skipped_dates?: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RoutineActivity {
  id: string;
  user_id: string;
  routine_id: string;
  title: string;
  description: string | null;
  notes?: string | null;
  category: string;
  priority: TaskPriority;
  start_time: string;
  end_time: string;
  crosses_midnight: boolean;
  weekday?: number | null;
  repeat_pattern: RoutineRepeatPattern;
  repeat_days: number[];
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface RoutineSubActivity {
  id: string;
  user_id: string;
  routine_activity_id: string;
  title: string;
  duration_minutes: number | null;
  notes: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface TaskSubActivity {
  id: string;
  user_id: string;
  task_id: string;
  routine_sub_activity_id: string | null;
  title: string;
  duration_minutes: number | null;
  notes: string | null;
  is_completed: boolean;
  completed_at: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface SubActivityProgress {
  completed: number;
  total: number;
  percentage: number;
}

export interface TaskCompletionRecord {
  id: string;
  user_id: string;
  task_id: string;
  record_date: string;
  status: 'Completed' | 'Missed' | 'Rescheduled';
  actual_seconds: number;
  planned_seconds: number;
  notes: string | null;
  missed_reason: string | null;
  recorded_at: string;
  created_at: string;
  updated_at: string;
}

export interface DailyGoal {
  id: string;
  user_id: string;
  goal_date: string;
  mit_1: string | null;
  mit_1_done: boolean;
  mit_2: string | null;
  mit_2_done: boolean;
  mit_3: string | null;
  mit_3_done: boolean;
  morning_confirmed: boolean;
  evening_reviewed: boolean;
  category_allocations: Record<string, number>;
  daily_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DailyReflection {
  id: string;
  user_id: string;
  reflection_date: string;
  accomplished: string;
  failed_to_complete: string;
  time_wasted_reason: string;
  improve_tomorrow: string;
  productivity_rating: number | null;
  created_at: string;
  updated_at: string;
}

export interface Habit {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  scheduled_days: number[];
  target_per_week: number;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface HabitCompletion {
  id: string;
  user_id: string;
  habit_id: string;
  completed_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  task_id: string | null;
  title: string;
  message: string;
  type: 'upcoming' | 'overdue' | 'planning' | 'evening_review' | 'system';
  dedup_key: string | null;
  is_read: boolean;
  scheduled_for: string;
  created_at: string;
  updated_at: string;
}
