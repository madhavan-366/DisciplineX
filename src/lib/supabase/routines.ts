import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, format, parseISO } from 'date-fns';
import {
  generateRoutineDatesForActivity,
  normalizeTimeHHMM,
} from '@/lib/scheduling';
import type { SubActivityDraft } from '@/lib/supabase/sub-activities';
import type {
  Routine,
  RoutineActivity,
  RoutineRepeatPattern,
  RoutineSubActivity,
  Task,
  TaskPriority,
} from '@/types/database';

export interface RoutineActivityDraft {
  id?: string;
  title: string;
  description?: string | null;
  notes?: string | null;
  category: string;
  priority: TaskPriority;
  start_time: string;
  end_time: string;
  crosses_midnight: boolean;
  weekday?: number | null;
  repeat_pattern: RoutineRepeatPattern;
  repeat_days: number[];
  sub_activities?: SubActivityDraft[];
}

export interface RoutineInput {
  name: string;
  description?: string | null;
  start_date: string;
  end_date: string;
  skipped_dates?: string[];
  activities: RoutineActivityDraft[];
}

/**
 * Generates idempotent main task payload rows for a routine's activities within [minDate, end_date],
 * respecting weekday-specific schedules and skipped_dates.
 */
export function buildRoutineGeneratedTaskRows(params: {
  userId: string;
  routineId: string;
  activities: RoutineActivity[];
  startDate: string;
  endDate: string;
  minDate?: string;
  skippedDates?: string[];
}) {
  const effectiveStart =
    params.minDate && params.minDate > params.startDate ? params.minDate : params.startDate;
  if (effectiveStart > params.endDate) return [];

  const skipped = params.skippedDates ?? [];

  const rows: Array<{
    user_id: string;
    title: string;
    description: string | null;
    completion_notes: string | null;
    task_date: string;
    start_time: string;
    end_time: string;
    crosses_midnight: boolean;
    category: string;
    priority: TaskPriority;
    status: 'Not Started';
    reminder_minutes: number;
    recurrence_rule: 'none';
    routine_id: string;
    routine_activity_id: string;
    is_routine_exception: boolean;
  }> = [];

  for (const act of params.activities) {
    const hasWeekday = act.weekday !== null && act.weekday !== undefined;
    const dates = generateRoutineDatesForActivity(
      effectiveStart,
      params.endDate,
      hasWeekday ? 'custom' : act.repeat_pattern,
      hasWeekday ? [act.weekday as number] : act.repeat_days,
      skipped
    );

    for (const d of dates) {
      rows.push({
        user_id: params.userId,
        title: act.title,
        description: act.description || null,
        completion_notes: act.notes || null,
        task_date: d,
        start_time: normalizeTimeHHMM(act.start_time),
        end_time: normalizeTimeHHMM(act.end_time),
        crosses_midnight: act.crosses_midnight,
        category: act.category,
        priority: act.priority,
        status: 'Not Started',
        reminder_minutes: 10,
        recurrence_rule: 'none',
        routine_id: params.routineId,
        routine_activity_id: act.id,
        is_routine_exception: false,
      });
    }
  }

  return rows;
}

/**
 * Builds task_sub_activities insert rows for newly created routine tasks.
 */
export function buildTaskSubActivityRowsForCreatedTasks(params: {
  userId: string;
  createdTasks: Array<Pick<Task, 'id' | 'routine_activity_id'>>;
  routineSubActivities: RoutineSubActivity[];
}) {
  const subsByActivityId = new Map<string, RoutineSubActivity[]>();
  for (const sub of params.routineSubActivities) {
    const list = subsByActivityId.get(sub.routine_activity_id) ?? [];
    list.push(sub);
    subsByActivityId.set(sub.routine_activity_id, list);
  }

  const rows: Array<{
    user_id: string;
    task_id: string;
    routine_sub_activity_id: string;
    title: string;
    duration_minutes: number | null;
    notes: string | null;
    is_completed: boolean;
    completed_at: null;
    sort_order: number;
  }> = [];

  for (const task of params.createdTasks) {
    if (!task.routine_activity_id) continue;
    const templateSubs = (subsByActivityId.get(task.routine_activity_id) ?? []).sort(
      (a, b) => a.sort_order - b.sort_order
    );
    for (let i = 0; i < templateSubs.length; i++) {
      const sub = templateSubs[i];
      rows.push({
        user_id: params.userId,
        task_id: task.id,
        routine_sub_activity_id: sub.id,
        title: sub.title,
        duration_minutes: sub.duration_minutes ?? null,
        notes: sub.notes ?? null,
        is_completed: false,
        completed_at: null,
        sort_order: sub.sort_order ?? i + 1,
      });
    }
  }

  return rows;
}

async function insertSubActivitiesForRoutineActivities(
  supabase: SupabaseClient,
  userId: string,
  savedActivities: RoutineActivity[],
  drafts: RoutineActivityDraft[]
): Promise<{ subActivities: RoutineSubActivity[]; error: string | null }> {
  const subRows: Array<{
    user_id: string;
    routine_activity_id: string;
    title: string;
    duration_minutes: number | null;
    notes: string | null;
    sort_order: number;
  }> = [];

  for (let i = 0; i < savedActivities.length; i++) {
    const savedAct = savedActivities[i];
    const draft = drafts[i];
    const subs = (draft?.sub_activities ?? []).filter((s) => s.title.trim().length > 0);
    for (let j = 0; j < subs.length; j++) {
      const sub = subs[j];
      subRows.push({
        user_id: userId,
        routine_activity_id: savedAct.id,
        title: sub.title.trim(),
        duration_minutes: sub.duration_minutes ?? null,
        notes: sub.notes?.trim() || null,
        sort_order: j + 1,
      });
    }
  }

  if (subRows.length === 0) {
    return { subActivities: [], error: null };
  }

  const { data, error } = await supabase
    .from('routine_sub_activities')
    .insert(subRows)
    .select('*');

  if (error) {
    return { subActivities: [], error: error.message };
  }

  return { subActivities: (data ?? []) as RoutineSubActivity[], error: null };
}

const SUPABASE_UPSERT_CHUNK_SIZE = 150;
const SUPABASE_IN_CHUNK_SIZE = 80;

async function insertMissingRoutineTaskRows(
  supabase: SupabaseClient,
  userId: string,
  rows: ReturnType<typeof buildRoutineGeneratedTaskRows>
): Promise<{ tasks: Task[]; error: string | null }> {
  if (rows.length === 0) return { tasks: [], error: null };

  const activityIds = Array.from(new Set(rows.map((r) => r.routine_activity_id)));
  const existingKeys = new Set<string>();

  for (let i = 0; i < activityIds.length; i += SUPABASE_IN_CHUNK_SIZE) {
    const chunk = activityIds.slice(i, i + SUPABASE_IN_CHUNK_SIZE);
    const { data: existingRows, error: exErr } = await supabase
      .from('tasks')
      .select('routine_activity_id, task_date')
      .eq('user_id', userId)
      .in('routine_activity_id', chunk);
    if (exErr) return { tasks: [], error: exErr.message };
    for (const r of (existingRows ?? []) as Array<{
      routine_activity_id: string | null;
      task_date: string;
    }>) {
      if (r.routine_activity_id) {
        existingKeys.add(`${r.routine_activity_id}|${r.task_date}`);
      }
    }
  }

  const missingRows = rows.filter(
    (r) => !existingKeys.has(`${r.routine_activity_id}|${r.task_date}`)
  );
  if (missingRows.length === 0) return { tasks: [], error: null };

  const createdTasks: Task[] = [];
  for (let i = 0; i < missingRows.length; i += SUPABASE_UPSERT_CHUNK_SIZE) {
    const chunk = missingRows.slice(i, i + SUPABASE_UPSERT_CHUNK_SIZE);
    const { data, error } = await supabase.from('tasks').insert(chunk).select('*');
    if (error) return { tasks: createdTasks, error: error.message };
    if (data) createdTasks.push(...(data as Task[]));
  }
  return { tasks: createdTasks, error: null };
}

async function insertTaskSubActivitiesForTasks(
  supabase: SupabaseClient,
  userId: string,
  createdTasks: Task[],
  routineSubActivities: RoutineSubActivity[]
): Promise<{ count: number; error: string | null }> {
  const rows = buildTaskSubActivityRowsForCreatedTasks({
    userId,
    createdTasks,
    routineSubActivities,
  });

  if (rows.length === 0) return { count: 0, error: null };

  const taskIds = Array.from(new Set(rows.map((r) => r.task_id)));
  const existingKeys = new Set<string>();

  for (let i = 0; i < taskIds.length; i += SUPABASE_IN_CHUNK_SIZE) {
    const chunk = taskIds.slice(i, i + SUPABASE_IN_CHUNK_SIZE);
    const { data: existingSubs, error: exErr } = await supabase
      .from('task_sub_activities')
      .select('task_id, routine_sub_activity_id')
      .eq('user_id', userId)
      .in('task_id', chunk);
    if (exErr) return { count: 0, error: exErr.message };
    for (const s of (existingSubs ?? []) as Array<{
      task_id: string;
      routine_sub_activity_id: string | null;
    }>) {
      if (s.routine_sub_activity_id) {
        existingKeys.add(`${s.task_id}|${s.routine_sub_activity_id}`);
      }
    }
  }

  const missingRows = rows.filter(
    (r) => !existingKeys.has(`${r.task_id}|${r.routine_sub_activity_id}`)
  );
  if (missingRows.length === 0) return { count: 0, error: null };

  for (let i = 0; i < missingRows.length; i += SUPABASE_UPSERT_CHUNK_SIZE) {
    const chunk = missingRows.slice(i, i + SUPABASE_UPSERT_CHUNK_SIZE);
    const { error } = await supabase.from('task_sub_activities').insert(chunk);
    if (error) return { count: 0, error: error.message };
  }

  return { count: missingRows.length, error: null };
}

/**
 * Creates a routine, saves its weekday-specific main activities & sub-activities,
 * and generates idempotent daily tasks & daily sub-activities for the entire date span.
 */
export async function createRoutineAndGenerateTasks(
  supabase: SupabaseClient,
  userId: string,
  input: RoutineInput
): Promise<{
  routine: Routine | null;
  generatedCount: number;
  subActivityCount: number;
  error: string | null;
}> {
  const skippedDates = Array.from(new Set(input.skipped_dates ?? [])).sort();

  const { data: routineData, error: rErr } = await supabase
    .from('routines')
    .insert({
      user_id: userId,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      start_date: input.start_date,
      end_date: input.end_date,
      skipped_dates: skippedDates,
      is_active: true,
    })
    .select('*')
    .single();

  if (rErr || !routineData) {
    return {
      routine: null,
      generatedCount: 0,
      subActivityCount: 0,
      error: rErr?.message ?? 'Failed to create routine',
    };
  }

  const routine = routineData as Routine;

  const activitiesPayload = input.activities.map((a, idx) => {
    const hasWeekday = a.weekday !== null && a.weekday !== undefined;
    return {
      user_id: userId,
      routine_id: routine.id,
      title: a.title.trim(),
      description: a.description?.trim() || null,
      notes: a.notes?.trim() || null,
      category: a.category,
      priority: a.priority,
      start_time: normalizeTimeHHMM(a.start_time),
      end_time: normalizeTimeHHMM(a.end_time),
      crosses_midnight: a.crosses_midnight,
      weekday: hasWeekday ? a.weekday : null,
      repeat_pattern: hasWeekday ? 'custom' : a.repeat_pattern,
      repeat_days: hasWeekday ? [a.weekday as number] : a.repeat_days,
      sort_order: idx + 1,
    };
  });

  const { data: actData, error: aErr } = await supabase
    .from('routine_activities')
    .insert(activitiesPayload)
    .select('*');

  if (aErr || !actData) {
    return {
      routine,
      generatedCount: 0,
      subActivityCount: 0,
      error: aErr?.message ?? 'Failed to save activities',
    };
  }

  const savedActivities = actData as RoutineActivity[];
  const { subActivities, error: subErr } = await insertSubActivitiesForRoutineActivities(
    supabase,
    userId,
    savedActivities,
    input.activities
  );

  if (subErr) {
    return { routine, generatedCount: 0, subActivityCount: 0, error: subErr };
  }

  const rows = buildRoutineGeneratedTaskRows({
    userId,
    routineId: routine.id,
    activities: savedActivities,
    startDate: routine.start_date,
    endDate: routine.end_date,
    skippedDates,
  });

  let createdTasks: Task[] = [];
  if (rows.length > 0) {
    const { tasks: insertedTasks, error: tErr } = await insertMissingRoutineTaskRows(
      supabase,
      userId,
      rows
    );
    if (tErr) {
      return { routine, generatedCount: 0, subActivityCount: 0, error: tErr };
    }
    createdTasks = insertedTasks;
  }

  const { count: subCount, error: taskSubErr } = await insertTaskSubActivitiesForTasks(
    supabase,
    userId,
    createdTasks,
    subActivities
  );

  if (taskSubErr) {
    return {
      routine,
      generatedCount: createdTasks.length || rows.length,
      subActivityCount: 0,
      error: taskSubErr,
    };
  }

  return {
    routine,
    generatedCount: rows.length,
    subActivityCount: subCount,
    error: null,
  };
}

export type RoutineApplyScope = 'today' | 'tomorrow' | 'template_only';

/**
 * Updates an existing routine, its weekday activities, and sub-activities, then applies changes
 * according to applyScope ('today' | 'tomorrow' | 'template_only').
 * Preserves existing routine_activity IDs where unchanged/updated in place, plus completed tasks,
 * past history, sub-activity completion history, and individual Routine (Edited) task exceptions.
 */
export async function updateRoutineAndApplyFutureTasks(
  supabase: SupabaseClient,
  userId: string,
  routineId: string,
  input: RoutineInput,
  todayStr: string,
  applyScope: RoutineApplyScope = 'today'
): Promise<{ generatedCount: number; subActivityCount: number; error: string | null }> {
  const skippedDates = Array.from(new Set(input.skipped_dates ?? [])).sort();

  const { error: rErr } = await supabase
    .from('routines')
    .update({
      name: input.name.trim(),
      description: input.description?.trim() || null,
      start_date: input.start_date,
      end_date: input.end_date,
      skipped_dates: skippedDates,
    })
    .eq('id', routineId)
    .eq('user_id', userId);

  if (rErr) return { generatedCount: 0, subActivityCount: 0, error: rErr.message };

  const effectiveApplyDate =
    applyScope === 'tomorrow'
      ? format(addDays(parseISO(todayStr), 1), 'yyyy-MM-dd')
      : todayStr;

  if (applyScope !== 'template_only') {
    // Check future tasks to protect any task that already has completed sub-activities
    const { data: futureTasksData } = await supabase
      .from('tasks')
      .select('id, task_date, title, start_time, status, is_routine_exception')
      .eq('user_id', userId)
      .eq('routine_id', routineId)
      .gte('task_date', effectiveApplyDate);

    const futureTasks = (futureTasksData ?? []) as Array<{
      id: string;
      task_date: string;
      title: string;
      start_time: string;
      status: string;
      is_routine_exception: boolean;
    }>;

    const candidateIdsToInspect = futureTasks
      .filter((t) => t.id && t.status !== 'Completed' && !t.is_routine_exception)
      .map((t) => t.id);

    const protectedTaskIds = new Set<string>();
    for (let i = 0; i < candidateIdsToInspect.length; i += SUPABASE_IN_CHUNK_SIZE) {
      const idChunk = candidateIdsToInspect.slice(i, i + SUPABASE_IN_CHUNK_SIZE);
      const { data: completedSubRows } = await supabase
        .from('task_sub_activities')
        .select('task_id')
        .eq('user_id', userId)
        .in('task_id', idChunk)
        .eq('is_completed', true);

      for (const row of (completedSubRows ?? []) as Array<{ task_id: string }>) {
        if (row.task_id) protectedTaskIds.add(row.task_id);
      }
    }

    // Delete future uncompleted non-exception tasks (excluding any with completed sub-activities)
    if (protectedTaskIds.size === 0) {
      const { error: delFutureErr } = await supabase
        .from('tasks')
        .delete()
        .eq('user_id', userId)
        .eq('routine_id', routineId)
        .gte('task_date', effectiveApplyDate)
        .neq('status', 'Completed')
        .eq('is_routine_exception', false);
      if (delFutureErr) {
        return { generatedCount: 0, subActivityCount: 0, error: delFutureErr.message };
      }
    } else {
      const deletableIds = candidateIdsToInspect.filter((id) => !protectedTaskIds.has(id));
      for (let i = 0; i < deletableIds.length; i += SUPABASE_IN_CHUNK_SIZE) {
        const idChunk = deletableIds.slice(i, i + SUPABASE_IN_CHUNK_SIZE);
        const { error: delFutureErr } = await supabase
          .from('tasks')
          .delete()
          .eq('user_id', userId)
          .eq('routine_id', routineId)
          .in('id', idChunk);
        if (delFutureErr) {
          return { generatedCount: 0, subActivityCount: 0, error: delFutureErr.message };
        }
      }
    }
  }

  // Fetch existing routine_activities so matching IDs can be updated in place (preserving FK links on preserved tasks)
  const { data: existingActsData, error: fetchActsErr } = await supabase
    .from('routine_activities')
    .select('id, routine_id')
    .eq('user_id', userId)
    .eq('routine_id', routineId);

  if (fetchActsErr) return { generatedCount: 0, subActivityCount: 0, error: fetchActsErr.message };

  const existingActIds = new Set(
    ((existingActsData ?? []) as Array<{ id: string; routine_id: string }>)
      .filter((a) => a.id && a.routine_id === routineId)
      .map((a) => a.id)
  );

  const retainedIds = new Set(
    input.activities
      .map((a) => a.id)
      .filter((id): id is string => Boolean(id && existingActIds.has(id)))
  );

  const idsToDelete = Array.from(existingActIds).filter((id) => !retainedIds.has(id));
  if (idsToDelete.length > 0) {
    const { error: delActErr } = await supabase
      .from('routine_activities')
      .delete()
      .eq('user_id', userId)
      .eq('routine_id', routineId)
      .in('id', idsToDelete);

    if (delActErr) return { generatedCount: 0, subActivityCount: 0, error: delActErr.message };
  }

  const savedActivities: RoutineActivity[] = [];
  const savedDraftsInOrder: RoutineActivityDraft[] = [];

  // Update existing activities in place
  for (let idx = 0; idx < input.activities.length; idx++) {
    const a = input.activities[idx];
    const hasWeekday = a.weekday !== null && a.weekday !== undefined;
    const fields = {
      title: a.title.trim(),
      description: a.description?.trim() || null,
      notes: a.notes?.trim() || null,
      category: a.category,
      priority: a.priority,
      start_time: normalizeTimeHHMM(a.start_time),
      end_time: normalizeTimeHHMM(a.end_time),
      crosses_midnight: a.crosses_midnight,
      weekday: hasWeekday ? a.weekday : null,
      repeat_pattern: hasWeekday ? 'custom' : a.repeat_pattern,
      repeat_days: hasWeekday ? [a.weekday as number] : a.repeat_days,
      sort_order: idx + 1,
    };

    if (a.id && existingActIds.has(a.id)) {
      const { data: updatedAct, error: updActErr } = await supabase
        .from('routine_activities')
        .update(fields)
        .eq('id', a.id)
        .eq('routine_id', routineId)
        .eq('user_id', userId)
        .select('*')
        .single();

      if (updActErr || !updatedAct) {
        return {
          generatedCount: 0,
          subActivityCount: 0,
          error: updActErr?.message ?? 'Failed to update routine activity',
        };
      }

      // Replace template sub-activities for this updated activity (daily instances have ON DELETE SET NULL)
      const { error: delSubsErr } = await supabase
        .from('routine_sub_activities')
        .delete()
        .eq('user_id', userId)
        .eq('routine_activity_id', a.id);

      if (delSubsErr) return { generatedCount: 0, subActivityCount: 0, error: delSubsErr.message };

      savedActivities.push(updatedAct as RoutineActivity);
      savedDraftsInOrder.push(a);
    }
  }

  // Insert newly added activities
  const toInsertDrafts = input.activities
    .map((a, idx) => ({ a, idx }))
    .filter(({ a }) => !a.id || !existingActIds.has(a.id));

  if (toInsertDrafts.length > 0) {
    const insertPayload = toInsertDrafts.map(({ a, idx }) => {
      const hasWeekday = a.weekday !== null && a.weekday !== undefined;
      return {
        user_id: userId,
        routine_id: routineId,
        title: a.title.trim(),
        description: a.description?.trim() || null,
        notes: a.notes?.trim() || null,
        category: a.category,
        priority: a.priority,
        start_time: normalizeTimeHHMM(a.start_time),
        end_time: normalizeTimeHHMM(a.end_time),
        crosses_midnight: a.crosses_midnight,
        weekday: hasWeekday ? a.weekday : null,
        repeat_pattern: hasWeekday ? 'custom' : a.repeat_pattern,
        repeat_days: hasWeekday ? [a.weekday as number] : a.repeat_days,
        sort_order: idx + 1,
      };
    });

    const { data: insertedActs, error: insActErr } = await supabase
      .from('routine_activities')
      .insert(insertPayload)
      .select('*');

    if (insActErr || !insertedActs) {
      return {
        generatedCount: 0,
        subActivityCount: 0,
        error: insActErr?.message ?? 'Failed to insert new routine activities',
      };
    }

    for (let i = 0; i < (insertedActs as RoutineActivity[]).length; i++) {
      savedActivities.push((insertedActs as RoutineActivity[])[i]);
      savedDraftsInOrder.push(toInsertDrafts[i].a);
    }
  }

  const { subActivities, error: subErr } = await insertSubActivitiesForRoutineActivities(
    supabase,
    userId,
    savedActivities,
    savedDraftsInOrder
  );
  if (subErr) return { generatedCount: 0, subActivityCount: 0, error: subErr };

  if (applyScope === 'template_only') {
    return { generatedCount: 0, subActivityCount: 0, error: null };
  }

  // Fetch any remaining future tasks (customized exceptions, completed, or partial sub-progress)
  const { data: existingFuture } = await supabase
    .from('tasks')
    .select('task_date, title, start_time, routine_activity_id')
    .eq('user_id', userId)
    .eq('routine_id', routineId)
    .gte('task_date', effectiveApplyDate);

  const preservedActivityDateKeys = new Set(
    (existingFuture ?? [])
      .filter((t) => Boolean(t.routine_activity_id))
      .map((t) => `${t.routine_activity_id}|${t.task_date}`)
  );

  const preservedSlotKeys = new Set(
    (existingFuture ?? []).map(
      (t) => `${t.task_date}|${String(t.start_time).slice(0, 5)}|${t.title}`
    )
  );

  const candidateRows = buildRoutineGeneratedTaskRows({
    userId,
    routineId,
    activities: savedActivities,
    startDate: input.start_date,
    endDate: input.end_date,
    minDate: effectiveApplyDate,
    skippedDates,
  }).filter(
    (row) =>
      !preservedActivityDateKeys.has(`${row.routine_activity_id}|${row.task_date}`) &&
      !preservedSlotKeys.has(`${row.task_date}|${row.start_time}|${row.title}`)
  );

  let createdTasks: Task[] = [];
  if (candidateRows.length > 0) {
    const { tasks: upserted, error: upsertErr } = await insertMissingRoutineTaskRows(
      supabase,
      userId,
      candidateRows
    );
    if (upsertErr) return { generatedCount: 0, subActivityCount: 0, error: upsertErr };
    createdTasks = upserted;
  }

  const { count: subCount, error: taskSubErr } = await insertTaskSubActivitiesForTasks(
    supabase,
    userId,
    createdTasks,
    subActivities
  );
  if (taskSubErr) {
    return { generatedCount: candidateRows.length, subActivityCount: 0, error: taskSubErr };
  }

  return { generatedCount: candidateRows.length, subActivityCount: subCount, error: null };
}

/**
 * Idempotently generates daily main activities + sub-activities for a custom date range / month
 * using an existing routine's weekday template, without overwriting existing or completed records.
 */
export async function generateRoutineTasksForRange(
  supabase: SupabaseClient,
  userId: string,
  routine: Routine,
  activities: RoutineActivity[],
  routineSubActivities: RoutineSubActivity[],
  params: {
    startDate: string;
    endDate: string;
    skippedDates?: string[];
  }
): Promise<{ generatedCount: number; subActivityCount: number; error: string | null }> {
  const skipped = Array.from(new Set(params.skippedDates ?? routine.skipped_dates ?? [])).sort();
  const nextStart = params.startDate < routine.start_date ? params.startDate : routine.start_date;
  const nextEnd = params.endDate > routine.end_date ? params.endDate : routine.end_date;

  const { error: updErr } = await supabase
    .from('routines')
    .update({
      start_date: nextStart,
      end_date: nextEnd,
      skipped_dates: skipped,
    })
    .eq('id', routine.id)
    .eq('user_id', userId);

  if (updErr) {
    return { generatedCount: 0, subActivityCount: 0, error: updErr.message };
  }

  const candidateRows = buildRoutineGeneratedTaskRows({
    userId,
    routineId: routine.id,
    activities,
    startDate: params.startDate,
    endDate: params.endDate,
    skippedDates: skipped,
  });

  if (candidateRows.length === 0) {
    return { generatedCount: 0, subActivityCount: 0, error: null };
  }

  const { tasks: createdTasks, error: tErr } = await insertMissingRoutineTaskRows(
    supabase,
    userId,
    candidateRows
  );

  if (tErr) {
    return { generatedCount: 0, subActivityCount: 0, error: tErr };
  }
  const { count: subCount, error: subErr } = await insertTaskSubActivitiesForTasks(
    supabase,
    userId,
    createdTasks,
    routineSubActivities
  );

  if (subErr) {
    return { generatedCount: createdTasks.length, subActivityCount: 0, error: subErr };
  }

  return {
    generatedCount: createdTasks.length,
    subActivityCount: subCount,
    error: null,
  };
}

export async function deleteRoutineWithOption(
  supabase: SupabaseClient,
  userId: string,
  routineId: string,
  deleteFutureUncompleted: boolean,
  todayStr: string
): Promise<{ error: string | null }> {
  if (deleteFutureUncompleted) {
    await supabase
      .from('tasks')
      .delete()
      .eq('user_id', userId)
      .eq('routine_id', routineId)
      .gte('task_date', todayStr)
      .neq('status', 'Completed');
  }

  const { error } = await supabase
    .from('routines')
    .delete()
    .eq('id', routineId)
    .eq('user_id', userId);

  return { error: error ? error.message : null };
}
