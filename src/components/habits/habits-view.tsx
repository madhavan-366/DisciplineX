'use client';

import { useCallback, useMemo, useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { Check, Flame, Loader2, Plus, Trash2, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { computeHabitStats } from '@/lib/analytics';
import { DAY_NAMES_SHORT } from '@/lib/constants';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { Habit, HabitCompletion } from '@/types/database';

const PRESET_HABITS = [
  'Morning exercise',
  'Daily reading',
  'Deep focus session',
  'Skill learning',
  'Journaling',
  'Consistent sleep schedule',
];

interface HabitsViewProps {
  userId: string;
  initialDate: string;
  initialHabits: Habit[];
  initialCompletions: HabitCompletion[];
  loadError?: string | null;
}

export function HabitsView({
  userId,
  initialDate,
  initialHabits,
  initialCompletions,
  loadError,
}: HabitsViewProps) {
  const [habits, setHabits] = useState<Habit[]>(initialHabits);
  const [completions, setCompletions] = useState<HabitCompletion[]>(initialCompletions);
  const [modalOpen, setModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [scheduledDays, setScheduledDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Habit | null>(null);

  const todayStr = initialDate;

  const last14Days = useMemo(() => {
    const today = parseISO(todayStr);
    return Array.from({ length: 14 }, (_, i) => {
      const d = addDays(today, i - 13);
      return {
        date: format(d, 'yyyy-MM-dd'),
        label: format(d, 'dd'),
        dayShort: format(d, 'EEEEE'),
        dayOfWeek: d.getDay(),
      };
    });
  }, [todayStr]);

  const reloadHabits = useCallback(async () => {
    const supabase = createClient();
    const [{ data: hData }, { data: cData }] = await Promise.all([
      supabase
        .from('habits')
        .select('*')
        .eq('user_id', userId)
        .eq('is_archived', false)
        .order('created_at', { ascending: true }),
      supabase
        .from('habit_completions')
        .select('*')
        .eq('user_id', userId)
        .order('completed_date', { ascending: false }),
    ]);

    if (hData) setHabits(hData as Habit[]);
    if (cData) setCompletions(cData as HabitCompletion[]);
  }, [userId]);

  function toggleDay(dayIdx: number) {
    setScheduledDays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx].sort()
    );
  }

  async function handleCreateHabit() {
    if (!newName.trim()) {
      toast.error('Habit name is required');
      return;
    }
    if (scheduledDays.length === 0) {
      toast.error('Select at least one scheduled day');
      return;
    }

    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.from('habits').insert({
      user_id: userId,
      name: newName.trim(),
      description: newDesc.trim() || null,
      scheduled_days: scheduledDays,
      target_per_week: scheduledDays.length,
    });
    setSaving(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success(`Created habit "${newName.trim()}"`);
    setNewName('');
    setNewDesc('');
    setScheduledDays([0, 1, 2, 3, 4, 5, 6]);
    setModalOpen(false);
    await reloadHabits();
  }

  async function handleToggleCompletion(habitId: string, dateStr: string) {
    const existing = completions.find(
      (c) => c.habit_id === habitId && c.completed_date === dateStr
    );
    const supabase = createClient();

    if (existing) {
      const { error } = await supabase
        .from('habit_completions')
        .delete()
        .eq('id', existing.id)
        .eq('user_id', userId);
      if (error) {
        toast.error(error.message);
        return;
      }
      setCompletions((prev) => prev.filter((c) => c.id !== existing.id));
    } else {
      const { data, error } = await supabase
        .from('habit_completions')
        .insert({
          user_id: userId,
          habit_id: habitId,
          completed_date: dateStr,
        })
        .select('*')
        .single();
      if (error) {
        toast.error(error.message);
        return;
      }
      if (data) setCompletions((prev) => [data as HabitCompletion, ...prev]);
    }
  }

  async function handleDeleteHabit(habit: Habit) {
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase
      .from('habits')
      .delete()
      .eq('id', habit.id)
      .eq('user_id', userId);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Removed "${habit.name}"`);
    setDeleteTarget(null);
    await reloadHabits();
  }

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-xs text-destructive">
          Failed to load habits from Supabase: {loadError}
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Habit &amp; Consistency Tracker</h1>
          <p className="text-sm text-muted-foreground">
            Build daily discipline. Streaks only evaluate your scheduled days so rest days never
            penalize your score.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" /> New Habit
        </Button>
      </div>

      {habits.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-4">
            <Flame className="h-8 w-8 text-primary mx-auto" />
            <div className="space-y-1">
              <p className="font-medium">No habits tracked yet</p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Start with core daily habits like Daily coding, SQL practice, Exercise, or Sleep
                schedule.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {PRESET_HABITS.map((preset) => (
                <Button
                  key={preset}
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setNewName(preset);
                    setModalOpen(true);
                  }}
                >
                  + {preset}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {habits.map((habit) => {
            const stats = computeHabitStats(habit, completions, todayStr);
            const todayDow = parseISO(todayStr).getDay();
            const isScheduledToday = habit.scheduled_days.includes(todayDow);

            return (
              <Card key={habit.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">{habit.name}</CardTitle>
                      <CardDescription>
                        {habit.description ? `${habit.description} · ` : ''}
                        Scheduled:{' '}
                        {habit.scheduled_days.length === 7
                          ? 'Every day'
                          : habit.scheduled_days.map((d) => DAY_NAMES_SHORT[d]).join(', ')}
                      </CardDescription>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant={stats.completedToday ? 'default' : 'outline'}
                        onClick={() => void handleToggleCompletion(habit.id, todayStr)}
                      >
                        <Check className="h-4 w-4" />
                        {stats.completedToday
                          ? 'Done Today'
                          : isScheduledToday
                            ? 'Mark Today'
                            : 'Log Bonus Day'}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Delete ${habit.name}`}
                        onClick={() => setDeleteTarget(habit)}
                        className="text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-lg border border-border bg-secondary/40 p-3 flex items-center justify-between">
                      <div>
                        <p className="text-muted-foreground">Current Streak</p>
                        <p className="text-xl font-semibold tabular-nums mt-0.5">
                          {stats.currentStreak}d
                        </p>
                      </div>
                      <Flame className="h-5 w-5 text-primary" />
                    </div>
                    <div className="rounded-lg border border-border bg-secondary/40 p-3 flex items-center justify-between">
                      <div>
                        <p className="text-muted-foreground">Longest Streak</p>
                        <p className="text-xl font-semibold tabular-nums mt-0.5">
                          {stats.longestStreak}d
                        </p>
                      </div>
                      <Trophy className="h-5 w-5 text-primary" />
                    </div>
                    <div className="rounded-lg border border-border bg-secondary/40 p-3 space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">This Week</span>
                        <span className="font-semibold tabular-nums">
                          {stats.weeklyConsistencyPercent}% ({stats.completedThisWeek}/
                          {stats.scheduledThisWeek})
                        </span>
                      </div>
                      <Progress value={stats.weeklyConsistencyPercent} />
                    </div>
                  </div>

                  {/* 14-day Habit Completion Calendar */}
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-2">
                      14-Day Completion Calendar (click any day to toggle)
                    </p>
                    <div className="grid grid-cols-7 sm:grid-cols-14 gap-1.5">
                      {last14Days.map((d) => {
                        const done = completions.some(
                          (c) => c.habit_id === habit.id && c.completed_date === d.date
                        );
                        const scheduled = habit.scheduled_days.includes(d.dayOfWeek);

                        return (
                          <button
                            key={d.date}
                            type="button"
                            onClick={() => void handleToggleCompletion(habit.id, d.date)}
                            title={`${d.date}${!scheduled ? ' (Rest day)' : ''}`}
                            className={cn(
                              'rounded-lg border py-2 text-center transition-colors cursor-pointer',
                              done
                                ? 'bg-primary text-primary-foreground border-primary'
                                : scheduled
                                  ? 'bg-card border-border hover:bg-accent'
                                  : 'bg-secondary/40 border-dashed border-border/60 text-muted-foreground opacity-65'
                            )}
                          >
                            <span className="block text-[10px] opacity-80">{d.dayShort}</span>
                            <span className="block text-xs font-semibold tabular-nums">
                              {d.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* New Habit Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogHeader>
          <DialogTitle>Create Habit</DialogTitle>
          <DialogDescription>
            Choose a daily or scheduled habit. Streaks only require the days you select.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {PRESET_HABITS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setNewName(preset)}
                className="rounded-md border border-border bg-secondary px-2 py-1 text-xs hover:bg-accent transition-colors cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="habit_name">Habit Name *</Label>
            <Input
              id="habit_name"
              placeholder="e.g. Daily coding (2 LeetCode problems)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="habit_desc">Description (optional)</Label>
            <Input
              id="habit_desc"
              placeholder="Minimum viable rule to count today as complete"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label>Scheduled Days</Label>
            <div className="flex flex-wrap gap-1.5">
              {DAY_NAMES_SHORT.map((dayName, idx) => {
                const active = scheduledDays.includes(idx);
                return (
                  <button
                    key={dayName}
                    type="button"
                    onClick={() => toggleDay(idx)}
                    className={cn(
                      'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                      active
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-card border-border text-muted-foreground hover:bg-accent'
                    )}
                  >
                    {dayName}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setModalOpen(false)}>
            Cancel
          </Button>
          <Button disabled={saving} onClick={() => void handleCreateHabit()}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Habit
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Delete Habit Confirmation Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogHeader>
          <DialogTitle>Delete Habit</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete &ldquo;{deleteTarget?.name}&rdquo; and its completion
            history? This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={saving}
            onClick={() => deleteTarget && void handleDeleteHabit(deleteTarget)}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete Habit
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
