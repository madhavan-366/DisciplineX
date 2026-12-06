'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  ListChecks,
  Loader2,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { DAY_NAMES_SHORT, WEEKDAY_ORDER_MON_FIRST } from '@/lib/constants';
import {
  computeEndTimeFromDuration,
  formatMinutesLabel,
  formatTimeDisplay,
  generateRoutineDatesForActivity,
  getTaskDurationMinutes,
  validateTaskTimeRange,
} from '@/lib/scheduling';
import {
  DECEMBER_2026_ROUTINE_NAME,
  ensureDecember2026MasterRoutine,
} from '@/lib/master-schedule-dec2026';
import {
  createRoutineAndGenerateTasks,
  deleteRoutineWithOption,
  generateRoutineTasksForRange,
  updateRoutineAndApplyFutureTasks,
  type RoutineActivityDraft,
  type RoutineApplyScope,
} from '@/lib/supabase/routines';
import type { SubActivityDraft } from '@/lib/supabase/sub-activities';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { HelpTip } from '@/components/ui/help-tip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CategoryBadge } from '@/components/tasks/task-status-badge';
import { cn } from '@/lib/utils';
import {
  DEFAULT_TASK_CATEGORIES,
  TASK_PRIORITIES,
  type Routine,
  type RoutineActivity,
  type RoutineSubActivity,
  type Task,
  type TaskCategoryItem,
  type TaskPriority,
  type UserSettings,
} from '@/types/database';

interface RoutinesViewProps {
  userId: string;
  settings: UserSettings | null;
  todayStr: string;
  initialCategories: TaskCategoryItem[];
  initialRoutines: Routine[];
  initialActivities: RoutineActivity[];
  initialRoutineSubActivities: RoutineSubActivity[];
  initialTasks: Task[];
  schemaMissing?: boolean;
  loadError?: string | null;
}

type WeekdayMap = Record<number, RoutineActivityDraft[]>;

function createEmptyWeekdayMap(): WeekdayMap {
  return { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
}

function makeEmptyMainActivity(weekday: number): RoutineActivityDraft {
  return {
    title: '',
    description: '',
    notes: '',
    category: 'Personal',
    priority: 'Medium',
    start_time: '07:00',
    end_time: '08:00',
    crosses_midnight: false,
    weekday,
    repeat_pattern: 'custom',
    repeat_days: [weekday],
    sub_activities: [],
  };
}

const DURATION_PRESETS = [30, 45, 60, 90, 120] as const;

export function RoutinesView({
  userId,
  settings,
  todayStr,
  initialCategories,
  initialRoutines,
  initialActivities,
  initialRoutineSubActivities,
  initialTasks,
  schemaMissing = false,
  loadError = null,
}: RoutinesViewProps) {
  const [routines, setRoutines] = useState<Routine[]>(initialRoutines);
  const [activities, setActivities] = useState<RoutineActivity[]>(initialActivities);
  const [routineSubs, setRoutineSubs] = useState<RoutineSubActivity[]>(
    initialRoutineSubActivities
  );
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [calendarMonth, setCalendarMonth] = useState<string>(todayStr);

  // Create / Edit Weekly & Monthly Routine Dialog
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<Routine | null>(null);
  const [routineName, setRoutineName] = useState('');
  const [routineDesc, setRoutineDesc] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(() =>
    format(endOfMonth(parseISO(todayStr)), 'yyyy-MM-dd')
  );
  const [selectedMonthValue, setSelectedMonthValue] = useState(() => todayStr.slice(0, 7));
  const [skippedDates, setSkippedDates] = useState<string[]>([]);
  const [skipDateInput, setSkipDateInput] = useState('');
  const [activeWeekday, setActiveWeekday] = useState<number>(1); // Default Monday
  const [weekdayActivities, setWeekdayActivities] = useState<WeekdayMap>(
    createEmptyWeekdayMap
  );
  const [copyPanelOpen, setCopyPanelOpen] = useState(false);
  const [copyTargets, setCopyTargets] = useState<number[]>([]);
  const [applyScope, setApplyScope] = useState<RoutineApplyScope>('today');
  const [saving, setSaving] = useState(false);
  const [importingMaster, setImportingMaster] = useState(false);
  const [cardWeekdayByRoutine, setCardWeekdayByRoutine] = useState<Record<string, number>>({});
  const [expandedAllDaysByRoutine, setExpandedAllDaysByRoutine] = useState<Record<string, boolean>>({});

  // Generate for Month / Range Dialog on existing routine
  const [generateTarget, setGenerateTarget] = useState<Routine | null>(null);
  const [genMonthValue, setGenMonthValue] = useState(() => todayStr.slice(0, 7));
  const [genStartDate, setGenStartDate] = useState(todayStr);
  const [genEndDate, setGenEndDate] = useState(() =>
    format(endOfMonth(parseISO(todayStr)), 'yyyy-MM-dd')
  );
  const [genSkippedDates, setGenSkippedDates] = useState<string[]>([]);
  const [genSkipInput, setGenSkipInput] = useState('');

  // Delete Confirmation
  const [deleteTarget, setDeleteTarget] = useState<Routine | null>(null);
  const [deleteFutureTasks, setDeleteFutureTasks] = useState(true);

  const timeFormat = settings?.time_format ?? '12h';

  const categoryNames = useMemo(() => {
    const names = new Set<string>(DEFAULT_TASK_CATEGORIES);
    for (const c of initialCategories) names.add(c.name);
    for (const a of activities) names.add(a.category);
    return Array.from(names);
  }, [initialCategories, activities]);

  const subsByActivityId = useMemo(() => {
    const map = new Map<string, RoutineSubActivity[]>();
    for (const sub of routineSubs) {
      const list = map.get(sub.routine_activity_id) ?? [];
      list.push(sub);
      map.set(sub.routine_activity_id, list);
    }
    return map;
  }, [routineSubs]);

  const reloadAll = useCallback(async () => {
    const supabase = createClient();
    const [
      { data: rData, error: rErr },
      { data: aData, error: aErr },
      { data: sData, error: sErr },
      { data: tData, error: tErr },
    ] = await Promise.all([
      supabase
        .from('routines')
        .select('*')
        .eq('user_id', userId)
        .order('start_date', { ascending: false }),
      supabase
        .from('routine_activities')
        .select('*')
        .eq('user_id', userId)
        .order('sort_order', { ascending: true }),
      supabase
        .from('routine_sub_activities')
        .select('*')
        .eq('user_id', userId)
        .order('sort_order', { ascending: true }),
      supabase
        .from('tasks')
        .select('*')
        .eq('user_id', userId)
        .not('routine_id', 'is', null)
        .order('task_date', { ascending: true })
        .order('start_time', { ascending: true }),
    ]);

    if (rErr || aErr || sErr || tErr) {
      toast.error('Failed to refresh routine data from the server. Please reload the page.');
      return;
    }

    if (rData) setRoutines(rData as Routine[]);
    if (aData) setActivities(aData as RoutineActivity[]);
    if (sData) setRoutineSubs(sData as RoutineSubActivity[]);
    if (tData) setTasks(tData as Task[]);
  }, [userId]);

  function applyMonthPreset(monthStr: string, forGenerate = false) {
    if (!/^\d{4}-\d{2}$/.test(monthStr)) return;
    const mStart = startOfMonth(parseISO(`${monthStr}-01`));
    const mEnd = endOfMonth(mStart);
    if (forGenerate) {
      setGenMonthValue(monthStr);
      setGenStartDate(format(mStart, 'yyyy-MM-dd'));
      setGenEndDate(format(mEnd, 'yyyy-MM-dd'));
    } else {
      setSelectedMonthValue(monthStr);
      setStartDate(format(mStart, 'yyyy-MM-dd'));
      setEndDate(format(mEnd, 'yyyy-MM-dd'));
    }
  }

  function openNewRoutine() {
    const monthStr = todayStr.slice(0, 7);
    const mStart = startOfMonth(parseISO(`${monthStr}-01`));
    const mEnd = endOfMonth(mStart);

    setEditingRoutine(null);
    setRoutineName('');
    setRoutineDesc('');
    setSelectedMonthValue(monthStr);
    setStartDate(format(mStart, 'yyyy-MM-dd'));
    setEndDate(format(mEnd, 'yyyy-MM-dd'));
    setSkippedDates([]);
    setSkipDateInput('');
    setActiveWeekday(1);
    setWeekdayActivities(createEmptyWeekdayMap());
    setCopyPanelOpen(false);
    setCopyTargets([]);
    setModalOpen(true);
  }

  function openEditRoutine(routine: Routine) {
    setEditingRoutine(routine);
    setApplyScope('today');
    setRoutineName(routine.name);
    setRoutineDesc(routine.description || '');
    setStartDate(routine.start_date);
    setEndDate(routine.end_date);
    setSelectedMonthValue(routine.start_date.slice(0, 7));
    setSkippedDates(routine.skipped_dates ?? []);
    setSkipDateInput('');
    setCopyPanelOpen(false);
    setCopyTargets([]);

    const map = createEmptyWeekdayMap();
    const routineActs = activities.filter((a) => a.routine_id === routine.id);

    for (const act of routineActs) {
      const targetDays =
        act.weekday !== null && act.weekday !== undefined
          ? [act.weekday]
          : act.repeat_pattern === 'daily'
            ? [0, 1, 2, 3, 4, 5, 6]
            : act.repeat_pattern === 'weekdays'
              ? [1, 2, 3, 4, 5]
              : act.repeat_pattern === 'weekends'
                ? [0, 6]
                : act.repeat_days;

      const subs: SubActivityDraft[] = (subsByActivityId.get(act.id) ?? [])
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((s) => ({
          id: s.id,
          title: s.title,
          duration_minutes: s.duration_minutes,
          notes: s.notes ?? '',
        }));

      for (const dow of targetDays) {
        map[dow].push({
          id: act.weekday === dow ? act.id : undefined,
          title: act.title,
          description: act.description || '',
          notes: act.notes || '',
          category: act.category,
          priority: act.priority,
          start_time: act.start_time.slice(0, 5),
          end_time: act.end_time.slice(0, 5),
          crosses_midnight: act.crosses_midnight,
          weekday: dow,
          repeat_pattern: 'custom',
          repeat_days: [dow],
          sub_activities: subs.map((s) => ({ ...s })),
        });
      }
    }

    const firstPopulated = WEEKDAY_ORDER_MON_FIRST.find((w) => map[w.dow].length > 0)?.dow ?? 1;
    setActiveWeekday(firstPopulated);
    setWeekdayActivities(map);
    setModalOpen(true);
  }

  function openGenerateModal(routine: Routine) {
    const nextMonthStart = startOfMonth(addMonths(parseISO(todayStr), 0));
    const nextMonthEnd = endOfMonth(nextMonthStart);
    setGenerateTarget(routine);
    setGenMonthValue(format(nextMonthStart, 'yyyy-MM'));
    setGenStartDate(format(nextMonthStart, 'yyyy-MM-dd'));
    setGenEndDate(format(nextMonthEnd, 'yyyy-MM-dd'));
    setGenSkippedDates(routine.skipped_dates ?? []);
    setGenSkipInput('');
  }

  function addMainActivityToDay(dow: number) {
    setWeekdayActivities((prev) => ({
      ...prev,
      [dow]: [...prev[dow], makeEmptyMainActivity(dow)],
    }));
  }

  function updateMainActivity(
    dow: number,
    idx: number,
    patch: Partial<RoutineActivityDraft>
  ) {
    setWeekdayActivities((prev) => ({
      ...prev,
      [dow]: prev[dow].map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  }

  function removeMainActivity(dow: number, idx: number) {
    setWeekdayActivities((prev) => ({
      ...prev,
      [dow]: prev[dow].filter((_, i) => i !== idx),
    }));
  }

  function addSubActivityToMain(dow: number, actIdx: number) {
    const current = weekdayActivities[dow][actIdx]?.sub_activities ?? [];
    updateMainActivity(dow, actIdx, {
      sub_activities: [...current, { title: '', duration_minutes: null, notes: '' }],
    });
  }

  function updateSubActivityInMain(
    dow: number,
    actIdx: number,
    subIdx: number,
    patch: Partial<SubActivityDraft>
  ) {
    const current = weekdayActivities[dow][actIdx]?.sub_activities ?? [];
    updateMainActivity(dow, actIdx, {
      sub_activities: current.map((s, i) => (i === subIdx ? { ...s, ...patch } : s)),
    });
  }

  function removeSubActivityInMain(dow: number, actIdx: number, subIdx: number) {
    const current = weekdayActivities[dow][actIdx]?.sub_activities ?? [];
    updateMainActivity(dow, actIdx, {
      sub_activities: current.filter((_, i) => i !== subIdx),
    });
  }

  function moveSubActivityInMain(
    dow: number,
    actIdx: number,
    subIdx: number,
    direction: -1 | 1
  ) {
    const current = [...(weekdayActivities[dow][actIdx]?.sub_activities ?? [])];
    const target = subIdx + direction;
    if (target < 0 || target >= current.length) return;
    const [moved] = current.splice(subIdx, 1);
    current.splice(target, 0, moved);
    updateMainActivity(dow, actIdx, { sub_activities: current });
  }

  const hasDecemberMaster = useMemo(
    () => routines.some((r) => r.name === DECEMBER_2026_ROUTINE_NAME),
    [routines]
  );

  const defaultPreviewDow = useMemo(() => parseISO(todayStr).getDay(), [todayStr]);

  async function handleImportDecemberMaster() {
    setImportingMaster(true);
    const supabase = createClient();
    const res = await ensureDecember2026MasterRoutine(supabase, userId);
    setImportingMaster(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.created
        ? `Added "${DECEMBER_2026_ROUTINE_NAME}" (${res.generatedCount} activities across Dec 1–31, 2026).`
        : res.generatedCount > 0
          ? `Topped up ${res.generatedCount} missing activities in "${DECEMBER_2026_ROUTINE_NAME}".`
          : `"${DECEMBER_2026_ROUTINE_NAME}" is already up to date.`
    );
    await reloadAll();
  }

  function syncActivityAcrossAllWeekdays(sourceDow: number, idx: number) {
    const sourceAct = weekdayActivities[sourceDow]?.[idx];
    if (!sourceAct) return;
    const matchStart = sourceAct.start_time.slice(0, 5);

    setWeekdayActivities((prev) => {
      const next = { ...prev };
      for (const targetDow of [0, 1, 2, 3, 4, 5, 6]) {
        if (targetDow === sourceDow) continue;
        const targetList = [...(next[targetDow] ?? [])];
        const matchIdx = targetList.findIndex(
          (item) => item.start_time.slice(0, 5) === matchStart
        );

        const clonedSubs = (sourceAct.sub_activities ?? []).map((s) => ({
          ...s,
          id: undefined,
        }));

        if (matchIdx >= 0) {
          const existingTarget = targetList[matchIdx];
          targetList[matchIdx] = {
            ...sourceAct,
            id: existingTarget.id,
            weekday: targetDow,
            repeat_pattern: 'custom',
            repeat_days: [targetDow],
            sub_activities: clonedSubs,
          };
        } else {
          targetList.push({
            ...sourceAct,
            id: undefined,
            weekday: targetDow,
            repeat_pattern: 'custom',
            repeat_days: [targetDow],
            sub_activities: clonedSubs,
          });
        }
        next[targetDow] = targetList;
      }
      return next;
    });

    toast.success(`Synced "${sourceAct.title || 'activity'}" across all 7 weekdays`);
  }

  function handleCopyWeekdaySchedule() {
    if (copyTargets.length === 0) {
      toast.error('Select at least one target weekday to copy to');
      return;
    }
    const sourceActs = weekdayActivities[activeWeekday];
    setWeekdayActivities((prev) => {
      const next = { ...prev };
      for (const targetDow of copyTargets) {
        if (targetDow === activeWeekday) continue;
        next[targetDow] = sourceActs.map((a) => ({
          ...a,
          id: undefined,
          weekday: targetDow,
          repeat_pattern: 'custom',
          repeat_days: [targetDow],
          sub_activities: (a.sub_activities ?? []).map((s) => ({ ...s, id: undefined })),
        }));
      }
      return next;
    });
    const sourceLabel = DAY_NAMES_SHORT[activeWeekday];
    toast.success(`Copied ${sourceLabel}'s schedule to ${copyTargets.length} day(s)`);
    setCopyPanelOpen(false);
    setCopyTargets([]);
  }

  const allDraftActivities = useMemo(() => {
    const list: RoutineActivityDraft[] = [];
    for (const w of WEEKDAY_ORDER_MON_FIRST) {
      for (const act of weekdayActivities[w.dow]) {
        list.push(act);
      }
    }
    return list;
  }, [weekdayActivities]);

  const generationPreview = useMemo(() => {
    if (!startDate || !endDate || endDate < startDate) {
      return { mainCount: 0, subCount: 0 };
    }
    let mainCount = 0;
    let subCount = 0;
    for (const act of allDraftActivities) {
      if (!act.title.trim()) continue;
      const dates = generateRoutineDatesForActivity(
        startDate,
        endDate,
        'custom',
        act.weekday !== null && act.weekday !== undefined ? [act.weekday] : act.repeat_days,
        skippedDates
      );
      mainCount += dates.length;
      const validSubs = (act.sub_activities ?? []).filter((s) => s.title.trim().length > 0).length;
      subCount += dates.length * validSubs;
    }
    return { mainCount, subCount };
  }, [allDraftActivities, startDate, endDate, skippedDates]);

  function addSkipDate(dateStr: string, forGenerate = false) {
    if (!dateStr) return;
    if (forGenerate) {
      if (!genSkippedDates.includes(dateStr)) {
        setGenSkippedDates((prev) => [...prev, dateStr].sort());
      }
      setGenSkipInput('');
    } else {
      if (!skippedDates.includes(dateStr)) {
        setSkippedDates((prev) => [...prev, dateStr].sort());
      }
      setSkipDateInput('');
    }
  }

  async function handleSaveRoutine() {
    if (!routineName.trim()) {
      toast.error('Routine name is required');
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      toast.error('End date must be on or after start date');
      return;
    }
    if (allDraftActivities.length === 0) {
      toast.error('Add at least one main activity on any weekday');
      return;
    }

    for (const w of WEEKDAY_ORDER_MON_FIRST) {
      const dayActs = weekdayActivities[w.dow];
      for (let i = 0; i < dayActs.length; i++) {
        const act = dayActs[i];
        if (!act.title.trim()) {
          toast.error(`${w.full}: Main activity #${i + 1} needs a name`);
          setActiveWeekday(w.dow);
          return;
        }
        const rangeCheck = validateTaskTimeRange(
          act.start_time,
          act.end_time,
          act.crosses_midnight
        );
        if (!rangeCheck.valid) {
          toast.error(`${w.full} — "${act.title}": ${rangeCheck.error}`);
          setActiveWeekday(w.dow);
          return;
        }
        const subs = act.sub_activities ?? [];
        for (let j = 0; j < subs.length; j++) {
          if (!subs[j].title.trim()) {
            toast.error(
              `${w.full} — "${act.title}": Sub-activity #${j + 1} needs a name`
            );
            setActiveWeekday(w.dow);
            return;
          }
        }
      }
    }

    setSaving(true);
    const supabase = createClient();

    if (editingRoutine) {
      const { generatedCount, subActivityCount, error } = await updateRoutineAndApplyFutureTasks(
        supabase,
        userId,
        editingRoutine.id,
        {
          name: routineName,
          description: routineDesc,
          start_date: startDate,
          end_date: endDate,
          skipped_dates: skippedDates,
          activities: allDraftActivities,
        },
        todayStr,
        applyScope
      );
      setSaving(false);
      if (error) {
        toast.error(error);
        return;
      }
      toast.success(
        applyScope === 'template_only'
          ? 'Weekly routine template saved (existing scheduled days left unchanged).'
          : `Routine updated — ${generatedCount} future main activities (${subActivityCount} sub-activities) scheduled; completed & edited records preserved.`
      );
    } else {
      const { generatedCount, subActivityCount, error } = await createRoutineAndGenerateTasks(
        supabase,
        userId,
        {
          name: routineName,
          description: routineDesc,
          start_date: startDate,
          end_date: endDate,
          skipped_dates: skippedDates,
          activities: allDraftActivities,
        }
      );
      setSaving(false);
      if (error) {
        toast.error(error);
        return;
      }
      toast.success(
        `Routine saved — generated ${generatedCount} main activities with ${subActivityCount} sub-activities.`
      );
    }

    setModalOpen(false);
    await reloadAll();
  }

  async function handleGenerateRangeConfirm() {
    if (!generateTarget) return;
    if (!genStartDate || !genEndDate || genEndDate < genStartDate) {
      toast.error('End date must be on or after start date');
      return;
    }

    setSaving(true);
    const supabase = createClient();
    const targetActs = activities.filter((a) => a.routine_id === generateTarget.id);
    const targetActIds = new Set(targetActs.map((a) => a.id));
    const targetSubs = routineSubs.filter((s) => targetActIds.has(s.routine_activity_id));

    const { generatedCount, subActivityCount, error } = await generateRoutineTasksForRange(
      supabase,
      userId,
      generateTarget,
      targetActs,
      targetSubs,
      {
        startDate: genStartDate,
        endDate: genEndDate,
        skippedDates: genSkippedDates,
      }
    );
    setSaving(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success(
      generatedCount === 0
        ? 'All matching dates in that range already have scheduled activities (no duplicates created).'
        : `Generated ${generatedCount} new main activities (${subActivityCount} sub-activities).`
    );
    setGenerateTarget(null);
    await reloadAll();
  }

  async function handleDeleteRoutine() {
    if (!deleteTarget) return;
    setSaving(true);
    const supabase = createClient();
    const { error } = await deleteRoutineWithOption(
      supabase,
      userId,
      deleteTarget.id,
      deleteFutureTasks,
      todayStr
    );
    setSaving(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success(`Deleted routine "${deleteTarget.name}"`);
    setDeleteTarget(null);
    await reloadAll();
  }

  const monthCalendarDays = useMemo(() => {
    const base = parseISO(calendarMonth);
    const mStart = startOfMonth(base);
    const mEnd = endOfMonth(base);
    return eachDayOfInterval({
      start: startOfWeek(mStart, { weekStartsOn: 1 }),
      end: endOfWeek(mEnd, { weekStartsOn: 1 }),
    });
  }, [calendarMonth]);

  const currentDayActivities = weekdayActivities[activeWeekday] ?? [];
  const activeWeekdayLabel =
    WEEKDAY_ORDER_MON_FIRST.find((w) => w.dow === activeWeekday)?.full ?? 'Monday';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              Weekly &amp; Monthly Routine Builder
            </h1>
            <HelpTip
              title="What is a routine?"
              description="A Routine combines a Monday–Sunday weekly template (with different Main Activities and Sub-Activities for each weekday) and a month or custom date range. Saving it generates independent daily tasks across all matching dates without duplicating records."
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Configure distinct main activities and nested sub-activities for each weekday, then
            generate your schedule across any month or date range.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!hasDecemberMaster && (
            <Button
              variant="outline"
              onClick={() => void handleImportDecemberMaster()}
              disabled={schemaMissing || importingMaster}
            >
              {importingMaster ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CalendarPlus className="h-4 w-4" />
              )}
              Load Dec 2026 Master Schedule
            </Button>
          )}
          <Button onClick={openNewRoutine} disabled={schemaMissing}>
            <Plus className="h-4 w-4" /> Create Weekly Routine
          </Button>
        </div>
      </div>

      {schemaMissing && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="p-4 flex items-start gap-3 text-sm">
            <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-destructive">
                Database Migration Required for Hierarchical Weekly Routines
              </p>
              <p className="text-xs text-muted-foreground">
                Your Supabase database is missing required routine tables or columns (such as{' '}
                <code className="font-mono text-foreground">routines</code>,{' '}
                <code className="font-mono text-foreground">routine_activities</code>,{' '}
                <code className="font-mono text-foreground">routine_sub_activities</code>,{' '}
                <code className="font-mono text-foreground">task_sub_activities</code>, or{' '}
                <code className="font-mono text-foreground">task_categories</code>). Run any
                unapplied migrations in order from{' '}
                <code className="font-mono text-foreground">supabase/migrations/</code> (without
                dropping or resetting existing data), then refresh this page.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {loadError && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="p-4 text-xs text-destructive">
            Failed to load routines from Supabase: {loadError}
          </CardContent>
        </Card>
      )}

      {/* Existing Routines */}
      {routines.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <Repeat className="h-8 w-8 text-primary mx-auto" />
            <div className="space-y-1">
              <p className="font-medium">No weekly routines configured yet</p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Build a custom Monday–Sunday weekly template with main activities and nested
                sub-activities, then generate your schedule across an entire month while skipping
                selected dates.
              </p>
            </div>
            <Button size="sm" onClick={openNewRoutine} disabled={schemaMissing}>
              <Plus className="h-4 w-4" /> Create First Routine
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {routines.map((routine) => {
            const routineActs = activities.filter((a) => a.routine_id === routine.id);
            const routineTasks = tasks.filter(
              (t) => t.routine_id === routine.id && !t.is_rescheduled
            );
            const completedCount = routineTasks.filter((t) => t.status === 'Completed').length;
            const skippedCount = routine.skipped_dates?.length ?? 0;

            return (
              <Card key={routine.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="text-base truncate">{routine.name}</CardTitle>
                      <CardDescription>
                        {routine.start_date} → {routine.end_date} · {routineTasks.length} main
                        activities ({completedCount} completed)
                        {skippedCount > 0 ? ` · ${skippedCount} skipped date(s)` : ''}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openGenerateModal(routine)}
                        title="Generate for another month or custom range"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Generate</span>
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Edit ${routine.name}`}
                        onClick={() => openEditRoutine(routine)}
                      >
                        <Edit3 className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Delete ${routine.name}`}
                        onClick={() => {
                          setDeleteFutureTasks(true);
                          setDeleteTarget(routine);
                        }}
                        className="text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {routine.description && (
                    <p className="text-xs text-muted-foreground">{routine.description}</p>
                  )}

                  {/* Weekday-by-Weekday Summary */}
                  {(() => {
                    const showAllDays = expandedAllDaysByRoutine[routine.id] ?? false;
                    const selectedDow = cardWeekdayByRoutine[routine.id] ?? defaultPreviewDow;
                    const visibleWeekdays = showAllDays
                      ? WEEKDAY_ORDER_MON_FIRST
                      : WEEKDAY_ORDER_MON_FIRST.filter((w) => w.dow === selectedDow);

                    return (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap gap-1">
                            {WEEKDAY_ORDER_MON_FIRST.map((w) => {
                              const isActive = !showAllDays && selectedDow === w.dow;
                              return (
                                <button
                                  key={w.dow}
                                  type="button"
                                  onClick={() => {
                                    setExpandedAllDaysByRoutine((prev) => ({
                                      ...prev,
                                      [routine.id]: false,
                                    }));
                                    setCardWeekdayByRoutine((prev) => ({
                                      ...prev,
                                      [routine.id]: w.dow,
                                    }));
                                  }}
                                  className={cn(
                                    'rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                                    isActive
                                      ? 'bg-primary text-primary-foreground border-primary'
                                      : 'bg-card border-border text-muted-foreground hover:bg-accent'
                                  )}
                                >
                                  {w.short}
                                </button>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedAllDaysByRoutine((prev) => ({
                                ...prev,
                                [routine.id]: !showAllDays,
                              }))
                            }
                            className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                          >
                            {showAllDays ? 'Single day view' : 'Show all 7 days'}
                          </button>
                        </div>

                        <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                          {visibleWeekdays.map((w) => {
                            const dayActs = routineActs
                              .filter((a) => {
                                if (a.weekday !== null && a.weekday !== undefined) {
                                  return a.weekday === w.dow;
                                }
                                if (a.repeat_pattern === 'daily') return true;
                                if (a.repeat_pattern === 'weekdays') return w.dow >= 1 && w.dow <= 5;
                                if (a.repeat_pattern === 'weekends') return w.dow === 0 || w.dow === 6;
                                return a.repeat_days.includes(w.dow);
                              })
                              .sort((a, b) => a.start_time.localeCompare(b.start_time));

                            if (dayActs.length === 0) return null;

                            return (
                              <div
                                key={w.dow}
                                className="rounded-lg border border-border bg-background/60 p-2.5 space-y-1.5"
                              >
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                                  {w.full} ({dayActs.length})
                                </p>
                                <div className="space-y-1.5">
                                  {dayActs.map((act) => {
                                    const actSubs = subsByActivityId.get(act.id) ?? [];
                                    const dur = getTaskDurationMinutes(
                                      act.start_time,
                                      act.end_time,
                                      act.crosses_midnight
                                    );

                                    return (
                                      <div
                                        key={`${w.dow}-${act.id}`}
                                        className="flex flex-wrap items-center justify-between gap-2 text-xs"
                                      >
                                        <div className="flex items-center gap-2 min-w-0">
                                          <span className="font-mono text-muted-foreground tabular-nums">
                                            {formatTimeDisplay(act.start_time, timeFormat)}–
                                            {formatTimeDisplay(act.end_time, timeFormat)} (
                                            {formatMinutesLabel(dur)})
                                          </span>
                                          <span className="font-medium truncate">{act.title}</span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          <CategoryBadge category={act.category} />
                                          {actSubs.length > 0 && (
                                            <Badge variant="secondary" className="text-[10px]">
                                              <ListChecks className="h-3 w-3 mr-1" />
                                              {actSubs.length} step{actSubs.length === 1 ? '' : 's'}
                                            </Badge>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Selected Month Routine Calendar */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-primary" />
              Routine Schedule Calendar — {format(parseISO(calendarMonth), 'MMMM yyyy')}
            </CardTitle>
            <CardDescription>
              Main activities generated across the month (preserving weekday differences)
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() =>
                setCalendarMonth(
                  format(addMonths(parseISO(calendarMonth), -1), 'yyyy-MM-dd')
                )
              }
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setCalendarMonth(todayStr)}
            >
              This Month
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() =>
                setCalendarMonth(
                  format(addMonths(parseISO(calendarMonth), 1), 'yyyy-MM-dd')
                )
              }
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-muted-foreground pb-2">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {monthCalendarDays.map((day) => {
              const dStr = format(day, 'yyyy-MM-dd');
              const inMonth = isSameMonth(day, parseISO(calendarMonth));
              const dayItems = tasks.filter(
                (t) => t.task_date === dStr && !t.is_rescheduled
              );

              return (
                <div
                  key={dStr}
                  className={cn(
                    'min-h-[84px] rounded-xl border border-border p-2 flex flex-col justify-between',
                    !inMonth && 'opacity-40 bg-secondary/30',
                    dStr === todayStr && 'border-primary'
                  )}
                >
                  <span className="text-xs font-semibold tabular-nums">{format(day, 'd')}</span>
                  {dayItems.length > 0 && (
                    <div className="space-y-0.5 mt-1">
                      {dayItems.slice(0, 2).map((t) => (
                        <p
                          key={t.id}
                          className={cn(
                            'text-[10px] truncate rounded px-1 py-0.5 bg-secondary',
                            t.status === 'Completed' && 'line-through opacity-70'
                          )}
                        >
                          {t.title}
                        </p>
                      ))}
                      {dayItems.length > 2 && (
                        <p className="text-[10px] text-muted-foreground">
                          +{dayItems.length - 2} more
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Create / Edit Weekly & Monthly Routine Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen} className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {editingRoutine
              ? 'Edit Weekly Routine & Apply to Future Dates'
              : 'Create Weekly & Monthly Routine'}
          </DialogTitle>
          <DialogDescription>
            {editingRoutine
              ? 'Updates future uncompleted activities while preserving completed records, past history, and customized daily instances.'
              : 'Configure main activities and nested sub-activities for each weekday, then generate your schedule for a month or custom date range.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Step 1: Routine Info & Date Range */}
          <div className="space-y-3 rounded-xl border border-border bg-secondary/20 p-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="routine_name">Routine Name *</Label>
                <Input
                  id="routine_name"
                  placeholder="e.g. Monthly Discipline Routine"
                  value={routineName}
                  onChange={(e) => setRoutineName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="routine_month_picker">Quick Month Preset</Label>
                <Input
                  id="routine_month_picker"
                  type="month"
                  value={selectedMonthValue}
                  onChange={(e) => applyMonthPreset(e.target.value, false)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="routine_desc">Description (optional)</Label>
              <Textarea
                id="routine_desc"
                rows={2}
                placeholder="Goals or focus notes for this routine..."
                value={routineDesc}
                onChange={(e) => setRoutineDesc(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="routine_start">Start Date *</Label>
                <Input
                  id="routine_start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="routine_end">End Date *</Label>
                <Input
                  id="routine_end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>

            {/* Skipped Dates */}
            <div className="space-y-2 pt-1">
              <Label className="text-xs">Skip Selected Dates (optional)</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="date"
                  value={skipDateInput}
                  min={startDate}
                  max={endDate}
                  onChange={(e) => setSkipDateInput(e.target.value)}
                  className="w-[165px] h-8 text-xs"
                  aria-label="Date to skip"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => addSkipDate(skipDateInput, false)}
                >
                  <Plus className="h-3.5 w-3.5" /> Skip Date
                </Button>
              </div>
              {skippedDates.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {skippedDates.map((d) => (
                    <span
                      key={d}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-mono"
                    >
                      {d}
                      <button
                        type="button"
                        aria-label={`Remove skipped date ${d}`}
                        onClick={() =>
                          setSkippedDates((prev) => prev.filter((item) => item !== d))
                        }
                        className="text-muted-foreground hover:text-destructive cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Step 2: Weekday Tabs (Mon..Sun) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-sm font-semibold">
                Weekly Schedule by Weekday
              </Label>
              <span className="text-xs text-muted-foreground">
                Configure each day independently
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {WEEKDAY_ORDER_MON_FIRST.map((w) => {
                const count = weekdayActivities[w.dow].length;
                const active = activeWeekday === w.dow;
                return (
                  <button
                    key={w.dow}
                    type="button"
                    onClick={() => {
                      setActiveWeekday(w.dow);
                      setCopyPanelOpen(false);
                    }}
                    className={cn(
                      'rounded-lg border px-2 py-2 text-center transition-colors cursor-pointer',
                      active
                        ? 'bg-primary text-primary-foreground border-primary shadow-2xs'
                        : 'bg-card border-border hover:bg-accent'
                    )}
                  >
                    <p className="text-xs font-semibold">{w.short}</p>
                    <p
                      className={cn(
                        'text-[10px] tabular-nums',
                        active ? 'text-primary-foreground/85' : 'text-muted-foreground'
                      )}
                    >
                      {count} {count === 1 ? 'item' : 'items'}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Active Weekday Panel */}
            <div className="rounded-xl border border-border bg-card p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">{activeWeekdayLabel} Schedule</h3>
                  <p className="text-[11px] text-muted-foreground">
                    {currentDayActivities.length} main activit
                    {currentDayActivities.length === 1 ? 'y' : 'ies'} configured
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {currentDayActivities.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 text-xs"
                      onClick={() => setCopyPanelOpen((v) => !v)}
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy to Other Days
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={() => addMainActivityToDay(activeWeekday)}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Main Activity
                  </Button>
                </div>
              </div>

              {copyPanelOpen && (
                <div className="rounded-lg border border-primary/30 bg-secondary/40 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium">
                      Copy {activeWeekdayLabel}&apos;s activities to:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setCopyTargets(
                            [1, 2, 3, 4, 5].filter((d) => d !== activeWeekday)
                          )
                        }
                        className="text-[11px] text-primary hover:underline cursor-pointer"
                      >
                        Mon–Fri
                      </button>
                      <span className="text-muted-foreground">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          setCopyTargets(
                            [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== activeWeekday)
                          )
                        }
                        className="text-[11px] text-primary hover:underline cursor-pointer"
                      >
                        All Days
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_ORDER_MON_FIRST.filter((w) => w.dow !== activeWeekday).map((w) => {
                      const selected = copyTargets.includes(w.dow);
                      return (
                        <button
                          key={w.dow}
                          type="button"
                          onClick={() =>
                            setCopyTargets((prev) =>
                              prev.includes(w.dow)
                                ? prev.filter((d) => d !== w.dow)
                                : [...prev, w.dow]
                            )
                          }
                          className={cn(
                            'rounded-md border px-2.5 py-1 text-xs cursor-pointer',
                            selected
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-card border-border hover:bg-accent'
                          )}
                        >
                          {w.short}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => setCopyPanelOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={handleCopyWeekdaySchedule}
                    >
                      Apply Copy
                    </Button>
                  </div>
                </div>
              )}

              {currentDayActivities.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-6 text-center space-y-2">
                  <p className="text-xs text-muted-foreground">
                    No main activities scheduled for {activeWeekdayLabel}.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addMainActivityToDay(activeWeekday)}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Main Activity to {activeWeekdayLabel}
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  {currentDayActivities.map((act, idx) => {
                    const actDuration = getTaskDurationMinutes(
                      act.start_time,
                      act.end_time,
                      act.crosses_midnight
                    );
                    const subs = act.sub_activities ?? [];

                    return (
                      <div
                        key={act.id ?? `${activeWeekday}-${idx}`}
                        className="rounded-xl border border-border bg-secondary/25 p-3 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-primary">
                            {activeWeekdayLabel} · Main Activity #{idx + 1} (
                            {formatMinutesLabel(actDuration)})
                          </span>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-[11px]"
                              title="Sync this activity to all 7 weekdays without overwriting other activities"
                              onClick={() => syncActivityAcrossAllWeekdays(activeWeekday, idx)}
                            >
                              <Repeat className="h-3 w-3" /> Sync All Days
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-destructive"
                              onClick={() => removeMainActivity(activeWeekday, idx)}
                              aria-label={`Remove ${activeWeekdayLabel} activity ${idx + 1}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <Input
                            placeholder="Main activity name *"
                            value={act.title}
                            onChange={(e) =>
                              updateMainActivity(activeWeekday, idx, { title: e.target.value })
                            }
                          />
                          <Input
                            placeholder="Short description (optional)"
                            value={act.description ?? ''}
                            onChange={(e) =>
                              updateMainActivity(activeWeekday, idx, {
                                description: e.target.value,
                              })
                            }
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <Select
                            value={act.category}
                            onChange={(e) =>
                              updateMainActivity(activeWeekday, idx, {
                                category: e.target.value,
                              })
                            }
                            aria-label="Activity category"
                          >
                            {categoryNames.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </Select>
                          <Select
                            value={act.priority}
                            onChange={(e) =>
                              updateMainActivity(activeWeekday, idx, {
                                priority: e.target.value as TaskPriority,
                              })
                            }
                            aria-label="Activity priority"
                          >
                            {TASK_PRIORITIES.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </Select>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 items-end">
                          <div className="space-y-1">
                            <Label className="text-[11px]">Start Time</Label>
                            <Input
                              type="time"
                              value={act.start_time}
                              onChange={(e) =>
                                updateMainActivity(activeWeekday, idx, {
                                  start_time: e.target.value,
                                })
                              }
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px]">End Time</Label>
                            <Input
                              type="time"
                              value={act.end_time}
                              onChange={(e) =>
                                updateMainActivity(activeWeekday, idx, {
                                  end_time: e.target.value,
                                })
                              }
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-1 flex gap-1">
                            {DURATION_PRESETS.map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => {
                                  const res = computeEndTimeFromDuration(act.start_time, m);
                                  updateMainActivity(activeWeekday, idx, {
                                    end_time: res.endTime,
                                    crosses_midnight: res.crossesMidnight,
                                  });
                                }}
                                className={cn(
                                  'flex-1 rounded-md border py-1.5 text-[11px] cursor-pointer',
                                  actDuration === m
                                    ? 'bg-primary text-primary-foreground border-primary'
                                    : 'bg-card border-border hover:bg-accent'
                                )}
                              >
                                {m >= 60 ? `${m / 60}h` : `${m}m`}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Checkbox
                              id={`crosses-${activeWeekday}-${idx}`}
                              checked={act.crosses_midnight}
                              onCheckedChange={(checked) =>
                                updateMainActivity(activeWeekday, idx, {
                                  crosses_midnight: checked,
                                })
                              }
                            />
                            <Label
                              htmlFor={`crosses-${activeWeekday}-${idx}`}
                              className="text-xs font-normal cursor-pointer"
                            >
                              Crosses midnight
                            </Label>
                          </div>
                          <Input
                            placeholder="Optional notes for this main activity..."
                            value={act.notes ?? ''}
                            onChange={(e) =>
                              updateMainActivity(activeWeekday, idx, { notes: e.target.value })
                            }
                            className="sm:w-72 h-8 text-xs"
                          />
                        </div>

                        {/* Nested Sub-Activities */}
                        <div className="border-t border-border/80 pt-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold flex items-center gap-1.5">
                              <ListChecks className="h-3.5 w-3.5 text-primary" />
                              Sub-Activities ({subs.length})
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => addSubActivityToMain(activeWeekday, idx)}
                            >
                              <Plus className="h-3 w-3" /> Add Sub-Activity
                            </Button>
                          </div>

                          {subs.length === 0 ? (
                            <p className="text-[11px] text-muted-foreground">
                              No sub-activities added yet. Add nested steps inside this main
                              activity.
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              {subs.map((sub, subIdx) => (
                                <div
                                  key={sub.id ?? `sub-${subIdx}`}
                                  className="rounded-lg border border-border bg-card p-2 space-y-1.5"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] font-mono text-muted-foreground w-5 text-center">
                                      {subIdx + 1}.
                                    </span>
                                    <Input
                                      value={sub.title}
                                      onChange={(e) =>
                                        updateSubActivityInMain(activeWeekday, idx, subIdx, {
                                          title: e.target.value,
                                        })
                                      }
                                      placeholder="Sub-activity name *"
                                      className="h-7 text-xs flex-1"
                                    />
                                    <Input
                                      type="number"
                                      min={1}
                                      max={1440}
                                      value={sub.duration_minutes ?? ''}
                                      onChange={(e) =>
                                        updateSubActivityInMain(activeWeekday, idx, subIdx, {
                                          duration_minutes: e.target.value
                                            ? Number(e.target.value)
                                            : null,
                                        })
                                      }
                                      placeholder="Min"
                                      className="h-7 text-xs w-18"
                                    />
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      className="h-7 w-7"
                                      disabled={subIdx === 0}
                                      aria-label={`Move sub-activity ${subIdx + 1} up`}
                                      onClick={() =>
                                        moveSubActivityInMain(activeWeekday, idx, subIdx, -1)
                                      }
                                    >
                                      <ArrowUp className="h-3 w-3" />
                                    </Button>
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      className="h-7 w-7"
                                      disabled={subIdx === subs.length - 1}
                                      aria-label={`Move sub-activity ${subIdx + 1} down`}
                                      onClick={() =>
                                        moveSubActivityInMain(activeWeekday, idx, subIdx, 1)
                                      }
                                    >
                                      <ArrowDown className="h-3 w-3" />
                                    </Button>
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      className="h-7 w-7 text-destructive"
                                      aria-label={`Remove sub-activity ${subIdx + 1}`}
                                      onClick={() =>
                                        removeSubActivityInMain(activeWeekday, idx, subIdx)
                                      }
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </Button>
                                  </div>
                                  <Input
                                    value={sub.notes ?? ''}
                                    onChange={(e) =>
                                      updateSubActivityInMain(activeWeekday, idx, subIdx, {
                                        notes: e.target.value,
                                      })
                                    }
                                    placeholder="Optional notes or instructions..."
                                    className="h-7 text-[11px]"
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {editingRoutine && (
            <div className="rounded-xl border border-border bg-secondary/30 p-3.5 space-y-2">
              <Label htmlFor="apply_scope" className="text-xs font-semibold">
                Apply Weekly Template Changes To
              </Label>
              <Select
                id="apply_scope"
                value={applyScope}
                onChange={(e) => setApplyScope(e.target.value as RoutineApplyScope)}
              >
                <option value="today">
                  Today &amp; future uncompleted activities (preserves Completed &amp; Routine (Edited))
                </option>
                <option value="tomorrow">
                  Tomorrow &amp; future uncompleted activities (leaves today unchanged)
                </option>
                <option value="template_only">
                  Save weekly template only (do not modify already-scheduled days)
                </option>
              </Select>
            </div>
          )}

          {/* Generation Summary */}
          <div className="rounded-lg border border-border bg-secondary/50 px-3 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>
              Will schedule{' '}
              <strong className="text-foreground tabular-nums">
                {generationPreview.mainCount}
              </strong>{' '}
              main activities and{' '}
              <strong className="text-foreground tabular-nums">
                {generationPreview.subCount}
              </strong>{' '}
              sub-activities
              {skippedDates.length > 0 ? ` (${skippedDates.length} date(s) skipped)` : ''}.
            </span>
            <span className="text-muted-foreground">
              {startDate} → {endDate}
            </span>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={saving} onClick={() => void handleSaveRoutine()}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingRoutine
              ? applyScope === 'template_only'
                ? 'Save Weekly Template'
                : 'Save & Apply to Future Dates'
              : 'Save Routine & Generate Schedule'}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Generate for Custom Date Range / Month Dialog */}
      <Dialog
        open={Boolean(generateTarget)}
        onOpenChange={(open) => !open && setGenerateTarget(null)}
      >
        <DialogHeader>
          <DialogTitle>Generate Schedule — {generateTarget?.name}</DialogTitle>
          <DialogDescription>
            Idempotently generate daily main activities and sub-activities for any month or custom
            date range. Existing or completed records are never duplicated or overwritten.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="gen_month">Month Preset</Label>
            <Input
              id="gen_month"
              type="month"
              value={genMonthValue}
              onChange={(e) => applyMonthPreset(e.target.value, true)}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="gen_start">Start Date</Label>
              <Input
                id="gen_start"
                type="date"
                value={genStartDate}
                onChange={(e) => setGenStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gen_end">End Date</Label>
              <Input
                id="gen_end"
                type="date"
                value={genEndDate}
                onChange={(e) => setGenEndDate(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Skip Dates (optional)</Label>
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={genSkipInput}
                onChange={(e) => setGenSkipInput(e.target.value)}
                className="w-[165px] h-8 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                onClick={() => addSkipDate(genSkipInput, true)}
              >
                <Plus className="h-3.5 w-3.5" /> Skip Date
              </Button>
            </div>
            {genSkippedDates.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {genSkippedDates.map((d) => (
                  <span
                    key={d}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-xs font-mono"
                  >
                    {d}
                    <button
                      type="button"
                      onClick={() =>
                        setGenSkippedDates((prev) => prev.filter((item) => item !== d))
                      }
                      className="text-muted-foreground hover:text-destructive cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setGenerateTarget(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={saving}
            onClick={() => void handleGenerateRangeConfirm()}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Generate Daily Activities
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogHeader>
          <DialogTitle>Delete Routine</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete &ldquo;{deleteTarget?.name}&rdquo;? Past completed
            records are always preserved.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 py-2">
          <Checkbox
            id="delete_future_tasks"
            checked={deleteFutureTasks}
            onCheckedChange={setDeleteFutureTasks}
          />
          <Label htmlFor="delete_future_tasks" className="text-xs font-normal cursor-pointer">
            Also remove future uncompleted activities generated by this routine
          </Label>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={saving}
            onClick={() => void handleDeleteRoutine()}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete Routine
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
