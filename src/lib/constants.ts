import type { RecurrenceRule, RoutineRepeatPattern, TaskPriority } from '@/types/database';

export const REMINDER_OPTIONS = [
  { label: 'No reminder', value: 'none' },
  { label: 'At task start', value: '0' },
  { label: '5 minutes before', value: '5' },
  { label: '10 minutes before', value: '10' },
  { label: '15 minutes before', value: '15' },
] as const;

export const RECURRENCE_LABELS: Record<RecurrenceRule, string> = {
  none: 'Does not repeat',
  daily: 'Every day',
  weekdays: 'Weekdays (Mon–Fri)',
  weekends: 'Weekends (Sat–Sun)',
  weekly: 'Weekly',
};

export const ROUTINE_REPEAT_LABELS: Record<RoutineRepeatPattern, string> = {
  daily: 'Every day',
  weekdays: 'Mon – Fri (Weekdays)',
  weekends: 'Sat – Sun (Weekends)',
  custom: 'Custom days',
};

export const DEFAULT_CATEGORIES_SEED = [
  { name: 'Personal', color_hex: '#8F7A68' },
  { name: 'Learning', color_hex: '#8B4A2B' },
  { name: 'Health & Fitness', color_hex: '#4D724D' },
  { name: 'Work', color_hex: '#6F4E37' },
  { name: 'Projects', color_hex: '#4E6458' },
  { name: 'Reading', color_hex: '#A46B2D' },
  { name: 'Other', color_hex: '#776B63' },
] as const;

export const CUSTOM_CATEGORY_PALETTE = [
  '#8B4A2B',
  '#4D724D',
  '#A46B2D',
  '#6F4E37',
  '#4E6458',
  '#9E6240',
  '#7A3B2E',
  '#7C6D5B',
] as const;

// Warm Espresso & Cream palette for built-in + custom categories (no blue/violet)
export const CATEGORY_COLORS: Record<string, { bg: string; text: string; hex: string }> = {
  Personal: {
    bg: 'bg-[#8F7A68]/14 dark:bg-slate-400/15',
    text: 'text-[#6D5B4B] dark:text-slate-200',
    hex: '#8F7A68',
  },
  Learning: {
    bg: 'bg-[#8B4A2B]/12 dark:bg-[#D98A4E]/18',
    text: 'text-[#7B3E20] dark:text-[#F4B886]',
    hex: '#8B4A2B',
  },
  'Health & Fitness': {
    bg: 'bg-[#4D724D]/14 dark:bg-[#22C55E]/15',
    text: 'text-[#365436] dark:text-[#4ADE80]',
    hex: '#4D724D',
  },
  Work: {
    bg: 'bg-[#6F4E37]/12 dark:bg-amber-400/15',
    text: 'text-[#5A3D29] dark:text-amber-200',
    hex: '#6F4E37',
  },
  Projects: {
    bg: 'bg-[#4E6458]/14 dark:bg-teal-400/15',
    text: 'text-[#394B41] dark:text-teal-200',
    hex: '#4E6458',
  },
  Reading: {
    bg: 'bg-[#A46B2D]/12 dark:bg-[#F59E0B]/15',
    text: 'text-[#84531D] dark:text-[#FCD34D]',
    hex: '#A46B2D',
  },
  Other: {
    bg: 'bg-[#776B63]/14 dark:bg-zinc-400/15',
    text: 'text-[#5B5049] dark:text-zinc-200',
    hex: '#776B63',
  },
};

export function getCategoryStyle(category: string, customHex?: string) {
  if (CATEGORY_COLORS[category]) return CATEGORY_COLORS[category];
  return {
    bg: 'bg-[#7C6D5B]/14 dark:bg-slate-400/15',
    text: 'text-[#5C4F40] dark:text-slate-200',
    hex: customHex || '#7C6D5B',
  };
}

export const PRIORITY_STYLES: Record<TaskPriority, string> = {
  Low: 'bg-[#EFE8DE] text-[#6B5A4C] border-[#DED2C3] dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700',
  Medium:
    'bg-[#F5EBDC] text-[#8B5A2B] border-[#E5D3B8] dark:bg-[#F59E0B]/15 dark:text-[#FBBF24] dark:border-[#F59E0B]/35',
  High: 'bg-[#F6E2D5] text-[#9A4223] border-[#E7C2AC] dark:bg-[#D98A4E]/18 dark:text-[#F4B886] dark:border-[#D98A4E]/40',
  Critical:
    'bg-[#F3D8D3] text-[#8F2820] border-[#E0B1A8] dark:bg-[#EF4444]/15 dark:text-[#F87171] dark:border-[#EF4444]/35',
};

export const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const WEEKDAY_ORDER_MON_FIRST = [
  { dow: 1, short: 'Mon', full: 'Monday' },
  { dow: 2, short: 'Tue', full: 'Tuesday' },
  { dow: 3, short: 'Wed', full: 'Wednesday' },
  { dow: 4, short: 'Thu', full: 'Thursday' },
  { dow: 5, short: 'Fri', full: 'Friday' },
  { dow: 6, short: 'Sat', full: 'Saturday' },
  { dow: 0, short: 'Sun', full: 'Sunday' },
] as const;
