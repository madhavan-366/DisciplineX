'use client';

import { useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Bell,
  Download,
  Info,
  Loader2,
  LogOut,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { CUSTOM_CATEGORY_PALETTE } from '@/lib/constants';
import { profileSchema } from '@/lib/validations';
import { generateProductivityCsv } from '@/lib/analytics';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { CategoryBadge } from '@/components/tasks/task-status-badge';
import type {
  DailyReflection,
  Profile,
  Task,
  TaskCategoryItem,
  UserSettings,
} from '@/types/database';
import type { z } from 'zod';

type ProfileValues = z.input<typeof profileSchema>;

const TIMEZONE_OPTIONS = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
];

interface SettingsViewProps {
  userId: string;
  userEmail: string;
  initialProfile: Profile | null;
  initialSettings: UserSettings | null;
  initialCategories: TaskCategoryItem[];
  categoriesSchemaReady?: boolean;
}

export function SettingsView({
  userId,
  userEmail,
  initialProfile,
  initialSettings,
  initialCategories,
  categoriesSchemaReady = true,
}: SettingsViewProps) {
  const router = useRouter();
  const { setTheme } = useTheme();

  const [themePref, setThemePref] = useState<'light' | 'dark' | 'system'>(
    initialSettings?.theme ?? 'system'
  );
  const [timeFormat, setTimeFormat] = useState<'12h' | '24h'>(
    initialSettings?.time_format ?? '12h'
  );
  const [timezone, setTimezone] = useState<string>(
    initialSettings?.timezone ?? 'Asia/Kolkata'
  );
  const [defaultReminder, setDefaultReminder] = useState<number>(
    initialSettings?.default_reminder_minutes ?? 10
  );
  const [browserNotifs, setBrowserNotifs] = useState<boolean>(
    initialSettings?.browser_notifications_enabled ?? false
  );
  const [planningReminderTime, setPlanningReminderTime] = useState<string>(
    initialSettings?.daily_planning_reminder_time?.slice(0, 5) ?? '08:00'
  );
  const [eveningReminderTime, setEveningReminderTime] = useState<string>(
    initialSettings?.evening_review_reminder_time?.slice(0, 5) ?? '21:00'
  );
  const [dailyWorkingHours, setDailyWorkingHours] = useState<number>(
    initialSettings?.daily_working_hours ?? 8
  );

  const [categories, setCategories] = useState<TaskCategoryItem[]>(initialCategories);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);

  const [savingSettings, setSavingSettings] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [permissionOverride, setPermissionOverride] = useState<
    NotificationPermission | 'unsupported' | null
  >(null);

  const detectedPermission = useSyncExternalStore<NotificationPermission | 'unsupported'>(
    () => () => {},
    () =>
      typeof window !== 'undefined' && 'Notification' in window
        ? window.Notification.permission
        : 'unsupported',
    () => 'default'
  );
  const browserPermission = permissionOverride ?? detectedPermission;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting: savingProfile },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      full_name: initialProfile?.full_name ?? '',
      daily_wake_time: initialProfile?.daily_wake_time?.slice(0, 5) ?? '06:30',
      daily_sleep_time: initialProfile?.daily_sleep_time?.slice(0, 5) ?? '23:00',
      preferred_daily_study_hours: initialProfile?.preferred_daily_study_hours ?? 6,
    },
  });

  async function onSaveProfile(rawValues: ProfileValues) {
    const values = profileSchema.parse(rawValues);
    const supabase = createClient();
    const { error } = await supabase
      .from('profiles')
      .upsert(
        {
          id: userId,
          full_name: values.full_name,
          daily_wake_time: values.daily_wake_time,
          daily_sleep_time: values.daily_sleep_time,
          preferred_daily_study_hours: values.preferred_daily_study_hours,
          onboarding_completed: true,
        },
        { onConflict: 'id' }
      );

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success('Profile updated');
    router.refresh();
  }

  async function handleAddCategory() {
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      toast.error('Enter a category name');
      return;
    }
    setAddingCategory(true);
    const supabase = createClient();
    const color = CUSTOM_CATEGORY_PALETTE[categories.length % CUSTOM_CATEGORY_PALETTE.length];
    const { data, error } = await supabase
      .from('task_categories')
      .upsert(
        {
          user_id: userId,
          name: trimmed,
          color_hex: color,
          is_default: false,
        },
        { onConflict: 'user_id,name' }
      )
      .select('*')
      .single();
    setAddingCategory(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    if (data) {
      setCategories((prev) =>
        prev.some((c) => c.id === data.id) ? prev : [...prev, data as TaskCategoryItem]
      );
    }
    setNewCategoryName('');
    toast.success(`Added category "${trimmed}"`);
  }

  async function handleDeleteCategory(cat: TaskCategoryItem) {
    const supabase = createClient();
    const { error } = await supabase
      .from('task_categories')
      .delete()
      .eq('id', cat.id)
      .eq('user_id', userId);
    if (error) {
      toast.error(error.message);
      return;
    }
    setCategories((prev) => prev.filter((c) => c.id !== cat.id));
    toast.success(`Removed custom category "${cat.name}"`);
  }

  async function handleToggleBrowserNotifs(nextVal: boolean) {
    if (nextVal) {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        toast.error('Browser notifications are not supported in this browser.');
        return;
      }
      if (window.Notification.permission === 'default') {
        const result = await window.Notification.requestPermission();
        setPermissionOverride(result);
        if (result !== 'granted') {
          toast.error('Permission denied. In-app notifications will still work.');
          setBrowserNotifs(false);
          return;
        }
      } else if (window.Notification.permission === 'denied') {
        toast.error('Notifications are blocked in your browser site settings.');
        setBrowserNotifs(false);
        return;
      }
    }
    setBrowserNotifs(nextVal);
  }

  async function handleSaveSettings() {
    setSavingSettings(true);
    const supabase = createClient();
    const { error } = await supabase.from('user_settings').upsert(
      {
        user_id: userId,
        theme: themePref,
        time_format: timeFormat,
        timezone,
        default_reminder_minutes: defaultReminder,
        browser_notifications_enabled: browserNotifs,
        daily_planning_reminder_time: planningReminderTime || null,
        evening_review_reminder_time: eveningReminderTime || null,
        daily_working_hours: Number(dailyWorkingHours) || 8,
      },
      { onConflict: 'user_id' }
    );
    setSavingSettings(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    setTheme(themePref);
    toast.success('Preferences saved');
    router.refresh();
  }

  async function handleExportCsv() {
    setExporting(true);
    const supabase = createClient();
    const [{ data: tasks }, { data: reflections }] = await Promise.all([
      supabase
        .from('tasks')
        .select('*')
        .eq('user_id', userId)
        .order('task_date', { ascending: true }),
      supabase
        .from('daily_reflections')
        .select('*')
        .eq('user_id', userId)
        .order('reflection_date', { ascending: true }),
    ]);

    setExporting(false);

    const csv = generateProductivityCsv({
      tasks: (tasks ?? []) as Task[],
      reflections: (reflections ?? []) as DailyReflection[],
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `disciplinex-export-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Productivity records exported to CSV');
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    toast.success('Signed out');
    router.push('/login');
    router.refresh();
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage your profile, categories, theme, reminders, and personal data export.
        </p>
      </div>

      {/* Profile */}
      <Card>
        <CardHeader>
          <CardTitle>Personal Profile</CardTitle>
          <CardDescription>Signed in as {userEmail}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSaveProfile)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="full_name">Full Name</Label>
              <Input id="full_name" {...register('full_name')} />
              {errors.full_name && (
                <p className="text-xs text-destructive">{errors.full_name.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="daily_wake_time">Daily Wake Time</Label>
                <Input id="daily_wake_time" type="time" {...register('daily_wake_time')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="daily_sleep_time">Daily Sleep Time</Label>
                <Input id="daily_sleep_time" type="time" {...register('daily_sleep_time')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="preferred_daily_study_hours">Daily Focus Goal (hrs)</Label>
                <Input
                  id="preferred_daily_study_hours"
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="20"
                  {...register('preferred_daily_study_hours')}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={savingProfile}>
                {savingProfile && <Loader2 className="h-4 w-4 animate-spin" />}
                <Save className="h-4 w-4" /> Save Profile
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Task Categories */}
      <Card>
        <CardHeader>
          <CardTitle>Task Categories</CardTitle>
          <CardDescription>
            Organize daily tasks and routines with built-in or custom categories
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!categoriesSchemaReady && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
              Custom categories require running{' '}
              <code className="font-mono">
                supabase/migrations/20261204000003_personal_productivity_and_routines.sql
              </code>{' '}
              in your Supabase SQL Editor.
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1"
              >
                <CategoryBadge category={cat.name} />
                {!cat.is_default && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteCategory(cat)}
                    aria-label={`Delete category ${cat.name}`}
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 max-w-sm">
            <Input
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="Add custom category..."
            />
            <Button
              type="button"
              variant="outline"
              disabled={addingCategory}
              onClick={() => void handleAddCategory()}
            >
              {addingCategory ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Add
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Display, Time & Reminder Preferences */}
      <Card>
        <CardHeader>
          <CardTitle>Preferences &amp; Reminders</CardTitle>
          <CardDescription>
            Customize theme, time format, timezone, and reminder intervals
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="theme_pref">Theme</Label>
              <Select
                id="theme_pref"
                value={themePref}
                onChange={(e) => {
                  const val = e.target.value as 'light' | 'dark' | 'system';
                  setThemePref(val);
                  setTheme(val);
                }}
              >
                <option value="light">Warm Cream (Light)</option>
                <option value="dark">Deep Espresso (Dark)</option>
                <option value="system">System Default</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="time_format">Time Format</Label>
              <Select
                id="time_format"
                value={timeFormat}
                onChange={(e) => setTimeFormat(e.target.value as '12h' | '24h')}
              >
                <option value="12h">12-hour (AM/PM)</option>
                <option value="24h">24-hour</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="timezone">Timezone</Label>
              <Select
                id="timezone"
                value={TIMEZONE_OPTIONS.includes(timezone) ? timezone : 'custom'}
                onChange={(e) => {
                  if (e.target.value !== 'custom') setTimezone(e.target.value);
                }}
              >
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
                {!TIMEZONE_OPTIONS.includes(timezone) && (
                  <option value="custom">{timezone}</option>
                )}
              </Select>
              <button
                type="button"
                onClick={() => {
                  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
                  if (localTz) setTimezone(localTz);
                }}
                className="text-[11px] text-primary underline cursor-pointer"
              >
                Use browser timezone
              </button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="daily_working_hours">Daily Productive Hours</Label>
              <Input
                id="daily_working_hours"
                type="number"
                step="0.5"
                min="1"
                max="20"
                value={dailyWorkingHours}
                onChange={(e) => setDailyWorkingHours(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-border pt-4">
            <div className="space-y-1.5">
              <Label htmlFor="default_reminder">Default Task Reminder</Label>
              <Select
                id="default_reminder"
                value={String(defaultReminder)}
                onChange={(e) => setDefaultReminder(Number(e.target.value))}
              >
                <option value="0">At task start</option>
                <option value="5">5 minutes before</option>
                <option value="10">10 minutes before</option>
                <option value="15">15 minutes before</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="planning_reminder">Daily Planning Reminder</Label>
              <Input
                id="planning_reminder"
                type="time"
                value={planningReminderTime}
                onChange={(e) => setPlanningReminderTime(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="evening_reminder">Evening Review Reminder</Label>
              <Input
                id="evening_reminder"
                type="time"
                value={eveningReminderTime}
                onChange={(e) => setEveningReminderTime(e.target.value)}
              />
            </div>
          </div>

          <div className="rounded-xl border border-border bg-secondary/40 p-4 space-y-2">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Bell className="h-4 w-4 text-primary" />
                <div>
                  <p className="text-sm font-medium">Browser Notifications</p>
                  <p className="text-xs text-muted-foreground">
                    Status: <span className="font-medium capitalize">{browserPermission}</span>
                  </p>
                </div>
              </div>
              <Switch
                checked={browserNotifs}
                onCheckedChange={(v) => void handleToggleBrowserNotifs(v)}
                aria-label="Enable browser notifications"
              />
            </div>
            <p className="text-xs text-muted-foreground flex items-start gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>
                Standard browser notifications trigger while DisciplineX is open in a tab. They are
                not guaranteed to fire when the browser is closed or your device is sleeping.
              </span>
            </p>
          </div>

          <div className="flex justify-end">
            <Button disabled={savingSettings} onClick={() => void handleSaveSettings()}>
              {savingSettings && <Loader2 className="h-4 w-4 animate-spin" />}
              <Save className="h-4 w-4" /> Save Preferences
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Data Export & Account */}
      <Card>
        <CardHeader>
          <CardTitle>Data Export &amp; Account</CardTitle>
          <CardDescription>
            Download all your scheduled tasks and daily reflections anytime
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="outline" disabled={exporting} onClick={() => void handleExportCsv()}>
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Export Productivity CSV
          </Button>

          <Button variant="destructive" onClick={() => void handleLogout()}>
            <LogOut className="h-4 w-4" /> Log Out
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
