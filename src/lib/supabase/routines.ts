import type { SupabaseClient } from '@supabase/supabase-js';
import {
  generateRoutineDatesForActivity,
  normalizeTimeHHMM,
} from '@/lib/scheduling';
import type {
  Routine,
  RoutineActivity,
  RoutineRepeatPattern,
  TaskPriority,
} from '@/types/database';

export interface RoutineActivityDraft {
  id?: string;
  title: string;
  description?: string | null;
  category: string;
  priority: TaskPriority;
  start_time: string;
  end_time: string;
  crosses_midnight: boolean;
  repeat_pattern: RoutineRepeatPattern;
  repeat_days: number[];
}

export interface RoutineInput {
  name: string;
  description?: string | null;
  start_date: string;
  end_date: string;
  activities: RoutineActivityDraft[];
}

/**
 * Generates idempotent task payload rows for a routine's activities within [minDate, end_date].
 */
export function buildRoutineGeneratedTaskRows(params: {
  userId: string;
  routineId: string;
  activities: RoutineActivity[];
  startDate: string;
  endDate: string;
  minDate?: string;
}) {
  const effectiveStart =
    params.minDate && params.minDate > params.startDate ? params.minDate : params.startDate;
  if (effectiveStart > params.endDate) return [];

  const rows: Array<{
    user_id: string;
    title: string;
    description: string | null;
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
    const dates = generateRoutineDatesForActivity(
      effectiveStart,
      params.endDate,
      act.repeat_pattern,
      act.repeat_days
    );
    for (const d of dates) {
      rows.push({
        user_id: params.userId,
        title: act.title,
        description: act.description || null,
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
 * Creates a routine, saves its activities, and generates idempotent daily tasks for the entire date span.
 */
export async function createRoutineAndGenerateTasks(
  supabase: SupabaseClient,
  userId: string,
  input: RoutineInput
): Promise<{
  routine: Routine | null;
  generatedCount: number;
  error: string | null;
}> {
  const { data: routineData, error: rErr } = await supabase
    .from('routines')
    .insert({
      user_id: userId,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      start_date: input.start_date,
      end_date: input.end_date,
      is_active: true,
    })
    .select('*')
    .single();

  if (rErr || !routineData) {
    return { routine: null, generatedCount: 0, error: rErr?.message ?? 'Failed to create routine' };
  }

  const routine = routineData as Routine;

  const activitiesPayload = input.activities.map((a, idx) => ({
    user_id: userId,
    routine_id: routine.id,
    title: a.title.trim(),
    description: a.description?.trim() || null,
    category: a.category,
    priority: a.priority,
    start_time: normalizeTimeHHMM(a.start_time),
    end_time: normalizeTimeHHMM(a.end_time),
    crosses_midnight: a.crosses_midnight,
    repeat_pattern: a.repeat_pattern,
    repeat_days: a.repeat_days,
    sort_order: idx + 1,
  }));

  const { data: actData, error: aErr } = await supabase
    .from('routine_activities')
    .insert(activitiesPayload)
    .select('*');

  if (aErr || !actData) {
    return { routine, generatedCount: 0, error: aErr?.message ?? 'Failed to save activities' };
  }

  const rows = buildRoutineGeneratedTaskRows({
    userId,
    routineId: routine.id,
    activities: actData as RoutineActivity[],
    startDate: routine.start_date,
    endDate: routine.end_date,
  });

  if (rows.length > 0) {
    const { error: tErr } = await supabase.from('tasks').upsert(rows, {
      onConflict: 'user_id,routine_activity_id,task_date',
      ignoreDuplicates: true,
    });
    if (tErr) {
      return { routine, generatedCount: 0, error: tErr.message };
    }
  }

  return { routine, generatedCount: rows.length, error: null };
}

/**
 * Updates an existing routine & its activities, then applies changes ONLY to future (>= todayStr)
 * uncompleted, non-customized tasks. Preserves completed tasks, past history, and individual task edits.
 */
export async function updateRoutineAndApplyFutureTasks(
  supabase: SupabaseClient,
  userId: string,
  routineId: string,
  input: RoutineInput,
  todayStr: string
): Promise<{ generatedCount: number; error: string | null }> {
  const { error: rErr } = await supabase
    .from('routines')
    .update({
      name: input.name.trim(),
      description: input.description?.trim() || null,
      start_date: input.start_date,
      end_date: input.end_date,
    })
    .eq('id', routineId)
    .eq('user_id', userId);

  if (rErr) return { generatedCount: 0, error: rErr.message };

  // Remove future uncompleted non-exception tasks before replacing routine activities
  // Note: tasks table has ON DELETE SET NULL on routine_activity_id, so completed/exception tasks stay intact!
  const { error: delFutureErr } = await supabase
    .from('tasks')
    .delete()
    .eq('user_id', userId)
    .eq('routine_id', routineId)
    .gte('task_date', todayStr)
    .neq('status', 'Completed')
    .eq('is_routine_exception', false);

  if (delFutureErr) return { generatedCount: 0, error: delFutureErr.message };

  // Replace routine_activities with updated definitions
  const { error: delActErr } = await supabase
    .from('routine_activities')
    .delete()
    .eq('user_id', userId)
    .eq('routine_id', routineId);

  if (delActErr) return { generatedCount: 0, error: delActErr.message };

  const activitiesPayload = input.activities.map((a, idx) => ({
    user_id: userId,
    routine_id: routineId,
    title: a.title.trim(),
    description: a.description?.trim() || null,
    category: a.category,
    priority: a.priority,
    start_time: normalizeTimeHHMM(a.start_time),
    end_time: normalizeTimeHHMM(a.end_time),
    crosses_midnight: a.crosses_midnight,
    repeat_pattern: a.repeat_pattern,
    repeat_days: a.repeat_days,
    sort_order: idx + 1,
  }));

  const { data: newActivities, error: insActErr } = await supabase
    .from('routine_activities')
    .insert(activitiesPayload)
    .select('*');

  if (insActErr || !newActivities) {
    return { generatedCount: 0, error: insActErr?.message ?? 'Failed to update activities' };
  }

  // Fetch any remaining future tasks (customized exceptions or already completed) to prevent duplicating same-slot tasks
  const { data: existingFuture } = await supabase
    .from('tasks')
    .select('task_date, title, start_time')
    .eq('user_id', userId)
    .eq('routine_id', routineId)
    .gte('task_date', todayStr);

  const preservedKeys = new Set(
    (existingFuture ?? []).map(
      (t) => `${t.task_date}|${String(t.start_time).slice(0, 5)}|${t.title}`
    )
  );

  const candidateRows = buildRoutineGeneratedTaskRows({
    userId,
    routineId,
    activities: newActivities as RoutineActivity[],
    startDate: input.start_date,
    endDate: input.end_date,
    minDate: todayStr,
  }).filter(
    (row) => !preservedKeys.has(`${row.task_date}|${row.start_time}|${row.title}`)
  );

  if (candidateRows.length > 0) {
    const { error: upsertErr } = await supabase.from('tasks').upsert(candidateRows, {
      onConflict: 'user_id,routine_activity_id,task_date',
      ignoreDuplicates: true,
    });
    if (upsertErr) return { generatedCount: 0, error: upsertErr.message };
  }

  return { generatedCount: candidateRows.length, error: null };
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
