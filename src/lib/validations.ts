import { z } from 'zod';
import {
  RECURRENCE_RULES,
  ROUTINE_REPEAT_PATTERNS,
  TASK_PRIORITIES,
} from '@/types/database';
import { validateTaskTimeRange } from '@/lib/scheduling';

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const signupSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters'),
    email: z.string().trim().email('Please enter a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
});

export const resetPasswordSchema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const profileSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name is required'),
  daily_wake_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Invalid time'),
  daily_sleep_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Invalid time'),
  preferred_daily_study_hours: z.coerce
    .number()
    .min(0.5, 'Must be at least 0.5 hours')
    .max(20, 'Cannot exceed 20 hours'),
});

export const taskFormSchema = z
  .object({
    title: z.string().trim().min(1, 'Task name is required').max(140, 'Task name is too long'),
    description: z.string().trim().max(1000).optional().nullable(),
    task_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date is required'),
    start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Start time is required'),
    end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'End time is required'),
    crosses_midnight: z.boolean().default(false),
    category: z.string().trim().min(1, 'Category is required').max(50, 'Category is too long'),
    priority: z.enum(TASK_PRIORITIES),
    reminder_minutes: z.string().default('10'), // 'none' | '0' | '5' | '10' | '15'
    recurrence_rule: z.enum(RECURRENCE_RULES).default('none'),
    completion_notes: z.string().trim().max(1000).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    const check = validateTaskTimeRange(data.start_time, data.end_time, data.crosses_midnight);
    if (!check.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.error ?? 'Invalid time range',
        path: ['end_time'],
      });
    }
  });

export const subActivitySchema = z.object({
  title: z.string().trim().min(1, 'Sub-activity name is required').max(140, 'Name is too long'),
  duration_minutes: z
    .union([z.coerce.number().int().min(1, 'Must be at least 1 minute').max(1440), z.literal(''), z.null(), z.undefined()])
    .transform((val) => (typeof val === 'number' && Number.isFinite(val) ? val : null)),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const routineActivitySchema = z
  .object({
    title: z.string().trim().min(1, 'Activity name is required').max(140),
    description: z.string().trim().max(500).optional().nullable(),
    notes: z.string().trim().max(1000).optional().nullable(),
    category: z.string().trim().min(1).max(50).default('Personal'),
    priority: z.enum(TASK_PRIORITIES).default('Medium'),
    start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Start time is required'),
    end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'End time is required'),
    crosses_midnight: z.boolean().default(false),
    weekday: z.number().int().min(0).max(6).nullable().optional(),
    repeat_pattern: z.enum(ROUTINE_REPEAT_PATTERNS).default('custom'),
    repeat_days: z.array(z.number().int().min(0).max(6)).min(1, 'Select at least one day'),
  })
  .superRefine((data, ctx) => {
    const check = validateTaskTimeRange(data.start_time, data.end_time, data.crosses_midnight);
    if (!check.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.error ?? 'Invalid time range',
        path: ['end_time'],
      });
    }
  });

export const routineSchema = z
  .object({
    name: z.string().trim().min(1, 'Routine name is required').max(120),
    description: z.string().trim().max(500).optional().nullable(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date is required'),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'End date is required'),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: 'End date must be on or after start date',
    path: ['end_date'],
  });

export const customCategorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(40),
  color_hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#6F4E37'),
});

export const habitSchema = z.object({
  name: z.string().trim().min(1, 'Habit name is required').max(100),
  description: z.string().trim().max(300).optional().nullable(),
  scheduled_days: z.array(z.number().int().min(0).max(6)).min(1, 'Select at least one day'),
});

export const reflectionSchema = z.object({
  accomplished: z.string().trim().max(2000),
  failed_to_complete: z.string().trim().max(2000),
  time_wasted_reason: z.string().trim().max(2000),
  improve_tomorrow: z.string().trim().max(2000),
  productivity_rating: z.coerce.number().int().min(1).max(5),
});
