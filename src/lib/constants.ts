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
    bg: 'bg-[#8F7A68]/14 dark:bg-[#B8A392]/20',
    text: 'text-[#6D5B4B] dark:text-[#D8C8BA]',
    hex: '#8F7A68',
  },
  Learning: {
    bg: 'bg-[#8B4A2B]/12 dark:bg-[#C97B53]/20',
    text: 'text-[#7B3E20] dark:text-[#E8A988]',
    hex: '#8B4A2B',
  },
  'Health & Fitness': {
    bg: 'bg-[#4D724D]/14 dark:bg-[#7DAA7D]/20',
    text: 'text-[#365436] dark:text-[#AED0AE]',
    hex: '#4D724D',
  },
  Work: {
    bg: 'bg-[#6F4E37]/12 dark:bg-[#B08968]/20',
    text: 'text-[#5A3D29] dark:text-[#D9BBA0]',
    hex: '#6F4E37',
  },
  Projects: {
    bg: 'bg-[#4E6458]/14 dark:bg-[#7FA08E]/20',
    text: 'text-[#394B41] dark:text-[#ACC7B8]',
    hex: '#4E6458',
  },
  Reading: {
    bg: 'bg-[#A46B2D]/12 dark:bg-[#D19A56]/20',
    text: 'text-[#84531D] dark:text-[#ECC087]',
    hex: '#A46B2D',
  },
  Other: {
    bg: 'bg-[#776B63]/14 dark:bg-[#9E9289]/20',
    text: 'text-[#5B5049] dark:text-[#C5BBB4]',
    hex: '#776B63',
  },
};

export function getCategoryStyle(category: string, customHex?: string) {
  if (CATEGORY_COLORS[category]) return CATEGORY_COLORS[category];
  return {
    bg: 'bg-[#7C6D5B]/14 dark:bg-[#A69784]/20',
    text: 'text-[#5C4F40] dark:text-[#CDC1B2]',
    hex: customHex || '#7C6D5B',
  };
}

export const PRIORITY_STYLES: Record<TaskPriority, string> = {
  Low: 'bg-[#EFE8DE] text-[#6B5A4C] border-[#DED2C3] dark:bg-[#2F241D] dark:text-[#B8A596] dark:border-[#44352B]',
  Medium:
    'bg-[#F5EBDC] text-[#8B5A2B] border-[#E5D3B8] dark:bg-[#3A2B1D] dark:text-[#DFAC7B] dark:border-[#553F29]',
  High: 'bg-[#F6E2D5] text-[#9A4223] border-[#E7C2AC] dark:bg-[#42271D] dark:text-[#E89472] dark:border-[#63392A]',
  Critical:
    'bg-[#F3D8D3] text-[#8F2820] border-[#E0B1A8] dark:bg-[#491F1C] dark:text-[#EF958E] dark:border-[#6E302B]',
};

export const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
