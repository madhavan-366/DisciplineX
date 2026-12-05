'use client';

import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ListChecks,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { computeSubActivityProgress } from '@/lib/scheduling';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface DemoSubActivity {
  id: string;
  title: string;
  duration: number | null;
  is_completed: boolean;
}

interface DemoMainActivity {
  id: string;
  weekday: 'Monday' | 'Tuesday';
  title: string;
  timeRange: string;
  durationMinutes: number;
  category: string;
  is_completed: boolean;
  subs: DemoSubActivity[];
}

function makeInitialDemoData(): DemoMainActivity[] {
  return [
    {
      id: 'demo-mon-1',
      weekday: 'Monday',
      title: 'Exercise',
      timeRange: '7:00 AM – 8:30 AM',
      durationMinutes: 90,
      category: 'Health & Fitness',
      is_completed: false,
      subs: [
        { id: 'ms-1', title: 'Dumbbell workout', duration: 25, is_completed: false },
        { id: 'ms-2', title: 'Squats', duration: 20, is_completed: false },
        { id: 'ms-3', title: 'Push-ups', duration: 15, is_completed: false },
        { id: 'ms-4', title: 'Stretching', duration: 15, is_completed: false },
      ],
    },
    {
      id: 'demo-mon-2',
      weekday: 'Monday',
      title: 'Learning',
      timeRange: '10:00 AM – 11:00 AM',
      durationMinutes: 60,
      category: 'Learning',
      is_completed: false,
      subs: [
        { id: 'ms-5', title: 'Python', duration: 30, is_completed: false },
        { id: 'ms-6', title: 'Practice problems', duration: 30, is_completed: false },
      ],
    },
    {
      id: 'demo-tue-1',
      weekday: 'Tuesday',
      title: 'Personal Development',
      timeRange: '7:00 AM – 8:30 AM',
      durationMinutes: 90,
      category: 'Reading',
      is_completed: false,
      subs: [
        { id: 'ts-1', title: 'Reading', duration: 35, is_completed: false },
        { id: 'ts-2', title: 'Note-taking', duration: 30, is_completed: false },
        { id: 'ts-3', title: 'Revision', duration: 25, is_completed: false },
      ],
    },
  ];
}

export function InteractiveDemoSandbox() {
  const [selectedDay, setSelectedDay] = useState<'Monday' | 'Tuesday'>('Monday');
  const [activities, setActivities] = useState<DemoMainActivity[]>(makeInitialDemoData);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    'demo-mon-1': true,
    'demo-tue-1': true,
  });
  const [newStepInputs, setNewStepInputs] = useState<Record<string, string>>({});

  const dayActivities = useMemo(
    () => activities.filter((a) => a.weekday === selectedDay),
    [activities, selectedDay]
  );

  const dayStats = useMemo(() => {
    const total = dayActivities.length;
    const completed = dayActivities.filter((a) => a.is_completed).length;
    const pending = total - completed;
    const rate = total === 0 ? 0 : Math.round((completed / total) * 100);
    return { total, completed, pending, rate };
  }, [dayActivities]);

  function toggleMain(id: string, checked: boolean) {
    setActivities((prev) =>
      prev.map((a) => (a.id === id ? { ...a, is_completed: checked } : a))
    );
  }

  function toggleSub(actId: string, subId: string, checked: boolean) {
    // Only updates the sub-activity; NEVER auto-completes the Main Activity
    setActivities((prev) =>
      prev.map((a) =>
        a.id === actId
          ? {
              ...a,
              subs: a.subs.map((s) =>
                s.id === subId ? { ...s, is_completed: checked } : s
              ),
            }
          : a
      )
    );
  }

  function addDemoSub(actId: string) {
    const raw = (newStepInputs[actId] ?? '').trim();
    if (!raw) return;
    setActivities((prev) =>
      prev.map((a) =>
        a.id === actId
          ? {
              ...a,
              subs: [
                ...a.subs,
                {
                  id: `demo-sub-${Date.now()}`,
                  title: raw,
                  duration: 15,
                  is_completed: false,
                },
              ],
            }
          : a
      )
    );
    setNewStepInputs((prev) => ({ ...prev, [actId]: '' }));
  }

  function deleteDemoSub(actId: string, subId: string) {
    setActivities((prev) =>
      prev.map((a) =>
        a.id === actId
          ? { ...a, subs: a.subs.filter((s) => s.id !== subId) }
          : a
      )
    );
  }

  function resetDemo() {
    setActivities(makeInitialDemoData());
    setNewStepInputs({});
    setExpandedIds({ 'demo-mon-1': true, 'demo-tue-1': true });
  }

  return (
    <Card className="border-primary/30">
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              Interactive Practice Sandbox (Demo Only)
            </CardTitle>
            <CardDescription>
              Try switching weekdays, checking sub-activities, adding steps, and marking Main
              Activities complete. Nothing here touches your real database.
            </CardDescription>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={resetDemo}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset Demo
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Weekday Tabs + Sandbox Main-Activity KPIs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-border bg-secondary p-1 w-fit">
            {(['Monday', 'Tuesday'] as const).map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => setSelectedDay(day)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  selectedDay === day
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {day} Schedule
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="secondary">Main Activities: {dayStats.total}</Badge>
            <Badge variant="success">Completed: {dayStats.completed}</Badge>
            <Badge variant="warning">Pending: {dayStats.pending}</Badge>
            <Badge variant="outline">Rate: {dayStats.rate}%</Badge>
          </div>
        </div>

        {/* Demo Main Activity Cards */}
        <div className="space-y-2.5">
          {dayActivities.map((act) => {
            const subProgress = computeSubActivityProgress(act.subs);
            const isExpanded = Boolean(expandedIds[act.id]);

            return (
              <div
                key={act.id}
                className={cn(
                  'rounded-xl border border-border bg-background/60 transition-colors',
                  act.is_completed && 'opacity-90'
                )}
              >
                <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="pt-0.5">
                      <Checkbox
                        checked={act.is_completed}
                        onCheckedChange={(checked) => toggleMain(act.id, checked)}
                        aria-label={`Demo complete ${act.title}`}
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                          {act.timeRange} ({act.durationMinutes} min)
                        </span>
                        <Badge variant={act.is_completed ? 'success' : 'secondary'}>
                          {act.is_completed ? 'Completed' : 'Pending'}
                        </Badge>
                        <span className="text-[11px] rounded-full bg-secondary px-2 py-0.5 font-medium tabular-nums">
                          <ListChecks className="inline h-3 w-3 mr-1 text-primary" />
                          {subProgress.completed}/{subProgress.total} ({subProgress.percentage}%)
                        </span>
                      </div>
                      <p
                        className={cn(
                          'font-semibold text-sm',
                          act.is_completed && 'line-through text-muted-foreground'
                        )}
                      >
                        {act.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground">Category: {act.category}</p>
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setExpandedIds((prev) => ({ ...prev, [act.id]: !isExpanded }))
                    }
                    className="self-start sm:self-center h-8 text-xs"
                  >
                    {isExpanded ? 'Hide steps' : `${act.subs.length} steps`}
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>

                {isExpanded && (
                  <div className="border-t border-border bg-secondary/30 p-3.5 space-y-2.5 rounded-b-xl">
                    <div className="space-y-1">
                      <p className="text-xs font-medium tabular-nums">
                        Progress: {subProgress.completed}/{subProgress.total} completed (
                        {subProgress.percentage}%)
                      </p>
                      <Progress value={subProgress.percentage} className="h-1.5" />
                    </div>

                    <div className="space-y-1.5">
                      {act.subs.map((sub) => (
                        <div
                          key={sub.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Checkbox
                              checked={sub.is_completed}
                              onCheckedChange={(checked) =>
                                toggleSub(act.id, sub.id, checked)
                              }
                              aria-label={`Demo sub-activity ${sub.title}`}
                            />
                            <span
                              className={cn(
                                'truncate font-medium',
                                sub.is_completed && 'line-through text-muted-foreground'
                              )}
                            >
                              {sub.title}
                            </span>
                            {sub.duration && (
                              <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                                {sub.duration}m
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteDemoSub(act.id, sub.id)}
                            aria-label={`Remove demo step ${sub.title}`}
                            className="text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <Input
                        value={newStepInputs[act.id] ?? ''}
                        onChange={(e) =>
                          setNewStepInputs((prev) => ({
                            ...prev,
                            [act.id]: e.target.value,
                          }))
                        }
                        placeholder="Add a practice sub-activity..."
                        className="h-8 text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs shrink-0"
                        onClick={() => addDemoSub(act.id)}
                      >
                        <Plus className="h-3 w-3" /> Add Step
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
