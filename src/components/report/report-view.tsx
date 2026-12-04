'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Save,
  Star,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { computeDailyProductivity } from '@/lib/analytics';
import { formatTimeDisplay, getDisplayTaskStatus } from '@/lib/scheduling';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { StatusBadge } from '@/components/tasks/task-status-badge';
import { cn } from '@/lib/utils';
import type { DailyReflection, Task, UserSettings } from '@/types/database';

interface ReportViewProps {
  userId: string;
  settings: UserSettings | null;
  initialDate: string;
  initialNowIso: string;
  initialTasks: Task[];
  initialReflection: DailyReflection | null;
  loadError?: string | null;
}

export function ReportView({
  userId,
  settings,
  initialDate,
  initialNowIso,
  initialTasks,
  initialReflection,
  loadError,
}: ReportViewProps) {
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [accomplished, setAccomplished] = useState(initialReflection?.accomplished ?? '');
  const [failedToComplete, setFailedToComplete] = useState(
    initialReflection?.failed_to_complete ?? ''
  );
  const [timeWastedReason, setTimeWastedReason] = useState(
    initialReflection?.time_wasted_reason ?? ''
  );
  const [improveTomorrow, setImproveTomorrow] = useState(
    initialReflection?.improve_tomorrow ?? ''
  );
  const [rating, setRating] = useState<number>(initialReflection?.productivity_rating ?? 4);
  const [saving, setSaving] = useState(false);

  const timeFormat = settings?.time_format ?? '12h';

  const loadForDate = useCallback(
    async (dateStr: string) => {
      const supabase = createClient();
      const [{ data: tData, error: tErr }, { data: rData }] = await Promise.all([
        supabase
          .from('tasks')
          .select('*')
          .eq('user_id', userId)
          .eq('task_date', dateStr)
          .order('start_time', { ascending: true }),
        supabase
          .from('daily_reflections')
          .select('*')
          .eq('user_id', userId)
          .eq('reflection_date', dateStr)
          .maybeSingle(),
      ]);

      if (tErr) toast.error(`Failed to load report tasks: ${tErr.message}`);
      if (tData) setTasks(tData as Task[]);
      const ref = rData as DailyReflection | null;
      setAccomplished(ref?.accomplished ?? '');
      setFailedToComplete(ref?.failed_to_complete ?? '');
      setTimeWastedReason(ref?.time_wasted_reason ?? '');
      setImproveTomorrow(ref?.improve_tomorrow ?? '');
      setRating(ref?.productivity_rating ?? 4);
    },
    [userId]
  );

  const handleDateChange = useCallback(
    (nextDate: string) => {
      setSelectedDate(nextDate);
      void loadForDate(nextDate);
    },
    [loadForDate]
  );

  const timezone = settings?.timezone ?? null;
  const [now, setNow] = useState<Date>(() => new Date(initialNowIso));

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const stats = useMemo(
    () => computeDailyProductivity(tasks, now, timezone),
    [tasks, now, timezone]
  );
  const incompleteTasks = useMemo(
    () =>
      tasks.filter(
        (t) => !t.is_rescheduled && getDisplayTaskStatus(t, now, timezone) === 'Pending'
      ),
    [tasks, now, timezone]
  );
  const missedTasks = useMemo(
    () =>
      tasks.filter(
        (t) => !t.is_rescheduled && getDisplayTaskStatus(t, now, timezone) === 'Missed'
      ),
    [tasks, now, timezone]
  );

  async function handleSaveReflection(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.from('daily_reflections').upsert(
      {
        user_id: userId,
        reflection_date: selectedDate,
        accomplished: accomplished.trim(),
        failed_to_complete: failedToComplete.trim(),
        time_wasted_reason: timeWastedReason.trim(),
        improve_tomorrow: improveTomorrow.trim(),
        productivity_rating: rating,
      },
      { onConflict: 'user_id,reflection_date' }
    );
    setSaving(false);

    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`End-of-Day reflection saved for ${selectedDate}`);
  }

  const plannedHours = (stats.plannedMinutes / 60).toFixed(1);
  const actualTrackedHours = (
    (stats.actualTrackedSeconds > 0
      ? stats.actualTrackedSeconds / 3600
      : stats.completedPlannedMinutes / 60) || 0
  ).toFixed(1);

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-xs text-destructive">
          Failed to load daily report data: {loadError}
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">End-of-Day Report</h1>
          <p className="text-sm text-muted-foreground">
            Objective daily metrics paired with honest accountability reflection.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() =>
              handleDateChange(format(addDays(parseISO(selectedDate), -1), 'yyyy-MM-dd'))
            }
            aria-label="Previous day"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Input
            type="date"
            value={selectedDate}
            onChange={(e) => e.target.value && handleDateChange(e.target.value)}
            className="w-[155px]"
          />
          <Button
            variant="outline"
            size="icon"
            onClick={() =>
              handleDateChange(format(addDays(parseISO(selectedDate), 1), 'yyyy-MM-dd'))
            }
            aria-label="Next day"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground">Planned Tasks</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">{stats.totalPlanned}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground">Completed</p>
            <p className="text-2xl font-semibold tabular-nums text-success mt-1">
              {stats.completedCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground">Missed</p>
            <p className="text-2xl font-semibold tabular-nums text-destructive mt-1">
              {stats.missedCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground">Completion</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">
              {stats.completionPercentage}%
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground">Planned Hours</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">{plannedHours}h</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground">Actual Tracked</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">{actualTrackedHours}h</p>
          </CardContent>
        </Card>
        <Card className="col-span-2 sm:col-span-1">
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground">Top Category</p>
            <p className="text-sm font-semibold truncate mt-2">
              {stats.mostProductiveCategory ?? '—'}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Incomplete & Missed Accountability */}
        <div className="lg:col-span-5 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Incomplete Tasks</CardTitle>
              <CardDescription>Tasks still pending on {selectedDate}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {incompleteTasks.length === 0 ? (
                <p className="text-xs text-muted-foreground">No incomplete tasks.</p>
              ) : (
                incompleteTasks.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-lg border border-border p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{t.title}</p>
                      <p className="text-xs text-muted-foreground font-mono">
                        {formatTimeDisplay(t.start_time, timeFormat)}–
                        {formatTimeDisplay(t.end_time, timeFormat)}
                      </p>
                    </div>
                    <StatusBadge status={getDisplayTaskStatus(t, now, timezone)} />
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Reasons for Missed Tasks</CardTitle>
              <CardDescription>Patterns that caused lost execution</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {missedTasks.length === 0 ? (
                <p className="text-xs text-muted-foreground">No missed tasks recorded.</p>
              ) : (
                missedTasks.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 space-y-1"
                  >
                    <p className="font-medium">{t.title}</p>
                    <p className="text-xs text-destructive flex items-center gap-1">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      {t.missed_reason || 'No reason provided'}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* Daily Reflection Form */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Daily Reflection</CardTitle>
            <CardDescription>
              Saved persistently in Supabase for {selectedDate}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveReflection} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Self-Rated Daily Discipline</Label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      aria-label={`Rate ${star} out of 5`}
                      className={cn(
                        'p-1.5 rounded-lg border transition-colors cursor-pointer',
                        rating >= star
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-card border-border text-muted-foreground hover:bg-accent'
                      )}
                    >
                      <Star className="h-4 w-4 fill-current" />
                    </button>
                  ))}
                  <span className="text-xs text-muted-foreground ml-2 tabular-nums">
                    {rating}/5
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="accomplished">1. What did I accomplish today?</Label>
                <Textarea
                  id="accomplished"
                  rows={2}
                  placeholder="Key problems solved, concepts mastered, milestones shipped..."
                  value={accomplished}
                  onChange={(e) => setAccomplished(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="failed_to_complete">2. What did I fail to complete?</Label>
                <Textarea
                  id="failed_to_complete"
                  rows={2}
                  placeholder="Blocks left unfinished or carried over..."
                  value={failedToComplete}
                  onChange={(e) => setFailedToComplete(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="time_wasted_reason">3. Why did I waste time?</Label>
                <Textarea
                  id="time_wasted_reason"
                  rows={2}
                  placeholder="Specific distractions, context switching, unclear priorities..."
                  value={timeWastedReason}
                  onChange={(e) => setTimeWastedReason(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="improve_tomorrow">4. What should I improve tomorrow?</Label>
                <Textarea
                  id="improve_tomorrow"
                  rows={2}
                  placeholder="One concrete adjustment for tomorrow's schedule..."
                  value={improveTomorrow}
                  onChange={(e) => setImproveTomorrow(e.target.value)}
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  <Save className="h-4 w-4" /> Save Reflection
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
