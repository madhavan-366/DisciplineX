'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutDashboard,
  ListChecks,
  Repeat,
  Sparkles,
} from 'lucide-react';
import { computeSubActivityProgress } from '@/lib/scheduling';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const WALKTHROUGH_STORAGE_PREFIX = 'disciplinex_walkthrough_v1_';

export function getWalkthroughStorageKey(userId: string) {
  return `${WALKTHROUGH_STORAGE_PREFIX}${userId}`;
}

export interface WalkthroughStep {
  id: string;
  title: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
  summary: string;
  bullets: string[];
  actionHref?: string;
  actionLabel?: string;
  hasInteractivePreview?: boolean;
}

export const WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    id: 'dashboard',
    title: '1. Understanding the Dashboard',
    subtitle: 'Your daily command center',
    icon: LayoutDashboard,
    summary:
      'The Dashboard shows today’s date, live clock in your timezone, how many Main Activities you have completed today, Today’s Timetable, and your next Upcoming Activities.',
    bullets: [
      'Progress bars and top KPI cards count only Main Activities — never mixing in sub-activities.',
      'Anything unchecked past its end time automatically shows as Missed (it never auto-completes).',
      'Use Quick Add ("Add Activity") at the top right whenever you want to add a single task for today.',
    ],
    actionHref: '/dashboard',
    actionLabel: 'View Dashboard',
  },
  {
    id: 'first-activity',
    title: '2. Creating Your First Main Activity',
    subtitle: 'One clear block per focus session',
    icon: CalendarDays,
    summary:
      'A Main Activity is one scheduled block on your day (such as "Morning Exercise" or "Study Session"). Instead of cluttering your timetable with tiny tasks, each Main Activity appears as ONE card.',
    bullets: [
      'Click "Add Activity" on the Dashboard, Daily Planner, or Calendar.',
      'Enter a Name, optional Description & Notes, Date, Category, and Priority.',
      'DisciplineX warns you if two activities overlap in time, while still letting you confirm if intentional.',
    ],
    actionHref: '/planner',
    actionLabel: 'Open Daily Planner',
  },
  {
    id: 'sub-activities',
    title: '3. Adding Sub-Activities',
    subtitle: 'Break big activities into simple steps',
    icon: ListChecks,
    summary:
      'Inside any Main Activity, you can add nested Sub-Activities (e.g., Dumbbell workout, Squats, Push-ups, Stretching inside Exercise). Each step can have its own optional duration and notes.',
    bullets: [
      'Add sub-activities inside the Create/Edit Activity form or directly inside any expanded card.',
      'Reorder steps using the up/down arrows, edit details inline, or remove steps anytime.',
      'Expand or collapse any Main Activity card to keep your daily schedule clean.',
    ],
  },
  {
    id: 'time-duration',
    title: '4. Setting a Time Duration',
    subtitle: 'Exact time blocks or quick presets',
    icon: Clock,
    summary:
      'Every Main Activity has a Start Time and End Time. Use the quick duration buttons (30m, 45m, 1h, 90m, 2h) to calculate the End Time automatically from your Start Time.',
    bullets: [
      'For late-night schedules that finish after midnight, check "Crosses midnight".',
      'You can also track real time spent using the Start / Pause timer button on daily cards.',
      'Sub-activity durations are optional notes — the Main Activity time block controls your schedule.',
    ],
  },
  {
    id: 'weekly-routine',
    title: '5. Creating a Weekly Routine',
    subtitle: 'Different schedules for Monday through Sunday',
    icon: Repeat,
    summary:
      'Open Monthly Routine in the sidebar to design a custom Monday–Sunday template. Every weekday tab can have completely different Main Activities and Sub-Activities.',
    bullets: [
      'Switch between Mon, Tue, Wed, Thu, Fri, Sat, and Sun tabs to configure each day independently.',
      'Use "Copy to Other Days" when two weekdays share similar blocks, then customize freely.',
      'Your weekly template stays separate from daily records so past completions stay safe.',
    ],
    actionHref: '/routines',
    actionLabel: 'Open Routine Builder',
  },
  {
    id: 'monthly-schedule',
    title: '6. Generating a Monthly Schedule',
    subtitle: 'Fill an entire month in one click',
    icon: Sparkles,
    summary:
      'Pick a Month Preset or custom Start/End Date, add any Skipped Dates (like holidays or rest days), and save. DisciplineX creates daily Main Activities and Sub-Activities for every matching weekday.',
    bullets: [
      'Duplicate prevention ensures re-generating the same range never creates duplicate tasks.',
      'Editing one daily task marks only that date as customized without changing your weekly template.',
      'Updating your weekly template later applies only to future uncompleted activities.',
    ],
    actionHref: '/routines',
    actionLabel: 'Try Monthly Routine',
  },
  {
    id: 'completion',
    title: '7. Marking Activities Complete',
    subtitle: 'Two independent completion levels (try the demo below)',
    icon: CheckCircle2,
    summary:
      'You stay 100% in control. Checking all Sub-Activities updates the card’s step progress to 100%, but NEVER auto-completes the Main Activity until you check its main box.',
    bullets: [
      'Try checking steps below: notice the Main Activity checkbox remains yours to check.',
      'You can also mark a Main Activity complete even if a few sub-activities were skipped.',
      'Unchecking reverses completion while keeping your historical completion log intact.',
    ],
    hasInteractivePreview: true,
  },
  {
    id: 'analytics',
    title: '8. Viewing Productivity Analytics',
    subtitle: 'Measure real consistency over time',
    icon: BarChart3,
    summary:
      'Analytics transforms your manually completed Main Activities into Daily, Weekly, and Monthly completion rates, Planned vs Completed hours, Category breakdowns, and a Monthly Heatmap.',
    bullets: [
      'Click any day square in the Monthly Heatmap to inspect that specific day and week.',
      'Pair Analytics with Habits (/habits) and Daily Report (/report) for streaks and end-of-day reflections.',
      'Need help anytime? Open "Help & Guide" in the sidebar to search guides or restart this tour.',
    ],
    actionHref: '/analytics',
    actionLabel: 'Open Analytics',
  },
];

interface OnboardingWalkthroughProps {
  userId: string;
  forceOpenSignal?: number;
  onClosed?: () => void;
}

const emptySubscribe = () => () => {};

export function OnboardingWalkthrough({
  userId,
  forceOpenSignal = 0,
  onClosed,
}: OnboardingWalkthroughProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  // Interactive preview state for Step 7 (purely in-memory, never touches DB)
  const [previewMainDone, setPreviewMainDone] = useState(false);
  const [previewSubs, setPreviewSubs] = useState([
    { id: 'p1', title: 'Warm-up & Dumbbell sets', duration: '25m', is_completed: true },
    { id: 'p2', title: 'Squats', duration: '20m', is_completed: true },
    { id: 'p3', title: 'Push-ups', duration: '15m', is_completed: false },
    { id: 'p4', title: 'Stretching', duration: '15m', is_completed: false },
  ]);

  // Auto-open once for first-time users who haven't completed or skipped yet
  useEffect(() => {
    if (!isClient || !userId) return;
    try {
      const status = window.localStorage.getItem(getWalkthroughStorageKey(userId));
      if (!status) {
        const timer = setTimeout(() => {
          setStepIndex(0);
          setOpen(true);
        }, 250);
        return () => clearTimeout(timer);
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, [isClient, userId]);

  // Restart trigger from Help Center or custom event
  useEffect(() => {
    if (forceOpenSignal > 0) {
      const timer = setTimeout(() => {
        setStepIndex(0);
        setOpen(true);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [forceOpenSignal]);

  useEffect(() => {
    function handleRestartEvent() {
      setStepIndex(0);
      setOpen(true);
    }
    window.addEventListener('disciplinex:restart-walkthrough', handleRestartEvent);
    return () =>
      window.removeEventListener('disciplinex:restart-walkthrough', handleRestartEvent);
  }, []);

  function persistStatus(status: 'completed' | 'skipped') {
    try {
      window.localStorage.setItem(getWalkthroughStorageKey(userId), status);
    } catch {
      // Ignore storage failures
    }
    setOpen(false);
    onClosed?.();
  }

  function togglePreviewSub(subId: string, nextCompleted: boolean) {
    setPreviewSubs((prev) =>
      prev.map((s) => (s.id === subId ? { ...s, is_completed: nextCompleted } : s))
    );
  }

  const currentStep = WALKTHROUGH_STEPS[stepIndex];
  const Icon = currentStep.icon;
  const previewProgress = computeSubActivityProgress(previewSubs);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          persistStatus('skipped');
        }
      }}
      className="max-w-xl"
    >
      <DialogHeader>
        <div className="flex items-center justify-between gap-2 pr-6">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-secondary-foreground">
            <BookOpen className="h-3 w-3 text-primary" />
            Quick Tour · Step {stepIndex + 1} of {WALKTHROUGH_STEPS.length}
          </span>
        </div>
        <div className="flex items-center gap-2.5 pt-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Icon className="h-4.5 w-4.5" />
          </div>
          <div>
            <DialogTitle>{currentStep.title}</DialogTitle>
            <DialogDescription>{currentStep.subtitle}</DialogDescription>
          </div>
        </div>
      </DialogHeader>

      <div className="space-y-4">
        <Progress
          value={Math.round(((stepIndex + 1) / WALKTHROUGH_STEPS.length) * 100)}
          className="h-1.5"
        />

        <p className="text-sm leading-relaxed text-foreground">{currentStep.summary}</p>

        <ul className="space-y-2 rounded-xl border border-border bg-secondary/40 p-3.5 text-xs text-muted-foreground">
          {currentStep.bullets.map((bullet, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="mt-1 h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
              <span className="leading-relaxed text-foreground/90">{bullet}</span>
            </li>
          ))}
        </ul>

        {currentStep.hasInteractivePreview && (
          <div className="rounded-xl border border-primary/30 bg-card p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Checkbox
                  checked={previewMainDone}
                  onCheckedChange={setPreviewMainDone}
                  aria-label="Preview main activity checkbox"
                />
                <div>
                  <p
                    className={cn(
                      'text-sm font-semibold',
                      previewMainDone && 'line-through text-muted-foreground'
                    )}
                  >
                    Morning Exercise (Preview)
                  </p>
                  <p className="text-[11px] font-mono text-muted-foreground">
                    7:00 AM – 8:30 AM · 1h 30m
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-medium rounded-full bg-secondary px-2 py-0.5 tabular-nums">
                {previewMainDone ? 'Main: Completed' : 'Main: Pending'}
              </span>
            </div>

            <div className="space-y-1.5 pl-6">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                <span>
                  Sub-activity Progress: {previewProgress.completed}/{previewProgress.total} (
                  {previewProgress.percentage}%)
                </span>
              </div>
              <Progress value={previewProgress.percentage} className="h-1.5" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                {previewSubs.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center gap-2 rounded-lg border border-border bg-background/60 px-2.5 py-1.5 text-left text-xs hover:bg-accent/50 transition-colors"
                  >
                    <Checkbox
                      id={`preview-sub-${sub.id}`}
                      checked={sub.is_completed}
                      onCheckedChange={(checked) => togglePreviewSub(sub.id, checked)}
                      aria-label={`Toggle ${sub.title}`}
                    />
                    <button
                      type="button"
                      onClick={() => togglePreviewSub(sub.id, !sub.is_completed)}
                      aria-pressed={sub.is_completed}
                      aria-label={`${sub.title} (${sub.duration})`}
                      className="flex flex-1 min-w-0 items-center justify-between gap-2 text-left cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        className={cn(
                          'flex-1 truncate',
                          sub.is_completed && 'line-through text-muted-foreground'
                        )}
                      >
                        {sub.title}
                      </span>
                      <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                        {sub.duration}
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Step dots */}
        <div className="flex items-center justify-center gap-1.5 pt-1">
          {WALKTHROUGH_STEPS.map((step, i) => (
            <button
              key={step.id}
              type="button"
              onClick={() => setStepIndex(i)}
              aria-label={`Go to step ${i + 1}: ${step.title}`}
              className={cn(
                'h-2 rounded-full transition-all cursor-pointer',
                i === stepIndex ? 'w-5 bg-primary' : 'w-2 bg-border hover:bg-muted-foreground'
              )}
            />
          ))}
        </div>
      </div>

      <DialogFooter className="flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-4">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => persistStatus('skipped')}
          >
            Skip tour
          </Button>
          {currentStep.actionHref && (
            <Link
              href={currentStep.actionHref}
              onClick={() => persistStatus('completed')}
              className="text-xs font-medium text-primary hover:underline px-2 py-1"
            >
              {currentStep.actionLabel} →
            </Link>
          )}
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Back
          </Button>
          {stepIndex < WALKTHROUGH_STEPS.length - 1 ? (
            <Button
              type="button"
              size="sm"
              onClick={() =>
                setStepIndex((i) => Math.min(WALKTHROUGH_STEPS.length - 1, i + 1))
              }
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => persistStatus('completed')}
            >
              Finish Tour
            </Button>
          )}
        </div>
      </DialogFooter>
    </Dialog>
  );
}
