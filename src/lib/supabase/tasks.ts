import type { SupabaseClient } from '@supabase/supabase-js';
import {
  generateRecurrenceDates,
  getTaskDurationMinutes,
  normalizeTimeHHMM,
} from '@/lib/scheduling';
import {
  syncTaskSubActivities,
  type SubActivityDraft,
} from '@/lib/supabase/sub-activities';
import type {
  RecurrenceRule,
  Task,
  TaskCategory,
  TaskPriority,
  TaskSubActivity,
} from '@/types/database';

export interface TaskPayloadInput {
  title: string;
  description?: string | null;
  task_date: string;
  start_time: string;
  end_time: string;
  crosses_midnight: boolean;
  category: TaskCategory;
  priority: TaskPriority;
  reminder_minutes: number | null;
  recurrence_rule: RecurrenceRule;
  completion_notes?: string | null;
  subActivities?: SubActivityDraft[];
}

function formatSupabaseTaskError(error: { code?: string; message: string }): string {
  if (error.code === '23514' && error.message.includes('tasks_category_check')) {
    return 'Database migration 000003 is required to save new categories. Run supabase/migrations/20261204000003_personal_productivity_and_routines.sql in your Supabase SQL Editor.';
  }
  return error.message;
}

export async function createTasksWithRecurrence(
  supabase: SupabaseClient,
  userId: string,
  input: TaskPayloadInput
): Promise<{ tasks: Task[]; error: string | null }> {
  const start = normalizeTimeHHMM(input.start_time);
  const end = normalizeTimeHHMM(input.end_time);

  if (input.recurrence_rule === 'none') {
    const { data, error } = await supabase
      .from('tasks')
      .insert({
        user_id: userId,
        title: input.title,
        description: input.description || null,
        task_date: input.task_date,
        start_time: start,
        end_time: end,
        crosses_midnight: input.crosses_midnight,
        category: input.category,
        priority: input.priority,
        status: 'Not Started',
        reminder_minutes: input.reminder_minutes,
        recurrence_rule: 'none',
        completion_notes: input.completion_notes || null,
      })
      .select('*');

    if (error) return { tasks: [], error: formatSupabaseTaskError(error) };
    const createdTasks = (data ?? []) as Task[];
    if (createdTasks.length > 0 && input.subActivities && input.subActivities.length > 0) {
      const subRows = createdTasks.flatMap((t) =>
        input.subActivities!
          .filter((s) => s.title.trim().length > 0)
          .map((s, idx) => ({
            user_id: userId,
            task_id: t.id,
            title: s.title.trim(),
            duration_minutes: s.duration_minutes ?? null,
            notes: s.notes?.trim() || null,
            is_completed: false,
            completed_at: null,
            sort_order: idx + 1,
          }))
      );
      if (subRows.length > 0) {
        const { error: subErr } = await supabase.from('task_sub_activities').insert(subRows);
        if (subErr) return { tasks: createdTasks, error: subErr.message };
      }
    }
    return { tasks: createdTasks, error: null };
  }

  const groupId = crypto.randomUUID();
  const dates = generateRecurrenceDates(input.task_date, input.recurrence_rule, 30);

  const rows = dates.map((d) => ({
    user_id: userId,
    title: input.title,
    description: input.description || null,
    task_date: d,
    start_time: start,
    end_time: end,
    crosses_midnight: input.crosses_midnight,
    category: input.category,
    priority: input.priority,
    status: 'Not Started',
    reminder_minutes: input.reminder_minutes,
    recurrence_rule: input.recurrence_rule,
    recurrence_group_id: groupId,
    completion_notes: input.completion_notes || null,
  }));

  const { data, error } = await supabase
    .from('tasks')
    .upsert(rows, {
      onConflict: 'user_id,recurrence_group_id,task_date',
      ignoreDuplicates: true,
    })
    .select('*');

  if (error) return { tasks: [], error: formatSupabaseTaskError(error) };
  const createdTasks = (data ?? []) as Task[];
  if (createdTasks.length > 0 && input.subActivities && input.subActivities.length > 0) {
    const subRows = createdTasks.flatMap((t) =>
      input.subActivities!
        .filter((s) => s.title.trim().length > 0)
        .map((s, idx) => ({
          user_id: userId,
          task_id: t.id,
          title: s.title.trim(),
          duration_minutes: s.duration_minutes ?? null,
          notes: s.notes?.trim() || null,
          is_completed: false,
          completed_at: null,
          sort_order: idx + 1,
        }))
    );
    if (subRows.length > 0) {
      const { error: subErr } = await supabase.from('task_sub_activities').insert(subRows);
      if (subErr) return { tasks: createdTasks, error: subErr.message };
    }
  }
  return { tasks: createdTasks, error: null };
}

export async function updateExistingTask(
  supabase: SupabaseClient,
  userId: string,
  taskId: string,
  input: TaskPayloadInput,
  markRoutineException = true
): Promise<{ task: Task | null; error: string | null }> {
  const { data, error } = await supabase
    .from('tasks')
    .update({
      title: input.title,
      description: input.description || null,
      task_date: input.task_date,
      start_time: normalizeTimeHHMM(input.start_time),
      end_time: normalizeTimeHHMM(input.end_time),
      crosses_midnight: input.crosses_midnight,
      category: input.category,
      priority: input.priority,
      reminder_minutes: input.reminder_minutes,
      recurrence_rule: input.recurrence_rule,
      completion_notes: input.completion_notes || null,
      ...(markRoutineException ? { is_routine_exception: true } : {}),
    })
    .eq('id', taskId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error) return { task: null, error: formatSupabaseTaskError(error) };

  if (input.subActivities !== undefined) {
    const { error: syncErr } = await syncTaskSubActivities(
      supabase,
      userId,
      taskId,
      input.subActivities
    );
    if (syncErr) {
      return { task: data as Task, error: syncErr };
    }
  }

  return { task: data as Task, error: null };
}

export async function deleteTaskById(
  supabase: SupabaseClient,
  userId: string,
  taskId: string
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', taskId)
    .eq('user_id', userId);
  return { error: error ? error.message : null };
}

export function computeLiveAccumulatedSeconds(task: Task): number {
  const base = task.accumulated_seconds ?? 0;
  if (!task.timer_started_at) return base;
  const elapsed = Math.max(
    0,
    Math.floor((Date.now() - new Date(task.timer_started_at).getTime()) / 1000)
  );
  return base + elapsed;
}

export async function startTaskTimer(
  supabase: SupabaseClient,
  userId: string,
  task: Task
): Promise<{ task: Task | null; error: string | null }> {
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('tasks')
    .update({
      status: 'In Progress',
      timer_started_at: task.timer_started_at ?? nowIso,
    })
    .eq('id', task.id)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error) return { task: null, error: error.message };
  return { task: data as Task, error: null };
}

export async function pauseTaskTimer(
  supabase: SupabaseClient,
  userId: string,
  task: Task
): Promise<{ task: Task | null; error: string | null }> {
  const totalSeconds = computeLiveAccumulatedSeconds(task);
  const { data, error } = await supabase
    .from('tasks')
    .update({
      accumulated_seconds: totalSeconds,
      timer_started_at: null,
    })
    .eq('id', task.id)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error) return { task: null, error: error.message };
  return { task: data as Task, error: null };
}

export async function completeTaskWithRecord(
  supabase: SupabaseClient,
  userId: string,
  task: Task,
  completionNotes?: string
): Promise<{ task: Task | null; error: string | null }> {
  const actualSeconds = computeLiveAccumulatedSeconds(task);
  const plannedSeconds =
    getTaskDurationMinutes(task.start_time, task.end_time, task.crosses_midnight) * 60;
  const nowIso = new Date().toISOString();
  const finalNotes = completionNotes !== undefined ? completionNotes : task.completion_notes;

  const { data, error } = await supabase
    .from('tasks')
    .update({
      status: 'Completed',
      accumulated_seconds: actualSeconds,
      timer_started_at: null,
      completed_at: nowIso,
      completion_notes: finalNotes || null,
    })
    .eq('id', task.id)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error) return { task: null, error: error.message };

  await supabase.from('task_completion_records').insert({
    user_id: userId,
    task_id: task.id,
    record_date: task.task_date,
    status: 'Completed',
    actual_seconds: actualSeconds > 0 ? actualSeconds : plannedSeconds,
    planned_seconds: plannedSeconds,
    notes: finalNotes || null,
  });

  return { task: data as Task, error: null };
}

/**
 * Manually checks or unchecks task completion.
 * Preserves completion history in task_completion_records even when undone.
 */
export async function toggleManualTaskCompletion(
  supabase: SupabaseClient,
  userId: string,
  task: Task,
  markCompleted: boolean
): Promise<{ task: Task | null; error: string | null }> {
  if (markCompleted) {
    return completeTaskWithRecord(supabase, userId, task);
  }

  const { data, error } = await supabase
    .from('tasks')
    .update({
      status: 'Not Started',
      completed_at: null,
      timer_started_at: null,
    })
    .eq('id', task.id)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error) return { task: null, error: error.message };
  return { task: data as Task, error: null };
}

export async function markTaskMissedWithRecord(
  supabase: SupabaseClient,
  userId: string,
  task: Task,
  reason: string
): Promise<{ task: Task | null; error: string | null }> {
  const actualSeconds = computeLiveAccumulatedSeconds(task);
  const plannedSeconds =
    getTaskDurationMinutes(task.start_time, task.end_time, task.crosses_midnight) * 60;

  const { data, error } = await supabase
    .from('tasks')
    .update({
      status: 'Missed',
      missed_reason: reason.trim() || 'No reason provided',
      accumulated_seconds: actualSeconds,
      timer_started_at: null,
    })
    .eq('id', task.id)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error) return { task: null, error: error.message };

  await supabase.from('task_completion_records').insert({
    user_id: userId,
    task_id: task.id,
    record_date: task.task_date,
    status: 'Missed',
    actual_seconds: actualSeconds,
    planned_seconds: plannedSeconds,
    missed_reason: reason.trim() || 'No reason provided',
  });

  return { task: data as Task, error: null };
}

export async function rescheduleTaskPreservingHistory(
  supabase: SupabaseClient,
  userId: string,
  originalTask: Task,
  params: {
    newDate: string;
    newStartTime: string;
    newEndTime: string;
    crossesMidnight: boolean;
  }
): Promise<{ updatedOriginal: Task | null; newTask: Task | null; error: string | null }> {
  const plannedSeconds =
    getTaskDurationMinutes(
      originalTask.start_time,
      originalTask.end_time,
      originalTask.crosses_midnight
    ) * 60;

  const { data: updatedOriginal, error: origErr } = await supabase
    .from('tasks')
    .update({
      is_rescheduled: true,
      rescheduled_to_date: params.newDate,
      timer_started_at: null,
    })
    .eq('id', originalTask.id)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (origErr) return { updatedOriginal: null, newTask: null, error: origErr.message };

  await supabase.from('task_completion_records').insert({
    user_id: userId,
    task_id: originalTask.id,
    record_date: originalTask.task_date,
    status: 'Rescheduled',
    actual_seconds: originalTask.accumulated_seconds ?? 0,
    planned_seconds: plannedSeconds,
    notes: `Rescheduled to ${params.newDate} (${params.newStartTime}–${params.newEndTime})`,
  });

  const { data: newTask, error: newErr } = await supabase
    .from('tasks')
    .insert({
      user_id: userId,
      title: originalTask.title,
      description: originalTask.description,
      task_date: params.newDate,
      start_time: normalizeTimeHHMM(params.newStartTime),
      end_time: normalizeTimeHHMM(params.newEndTime),
      crosses_midnight: params.crossesMidnight,
      category: originalTask.category,
      priority: originalTask.priority,
      status: 'Not Started',
      reminder_minutes: originalTask.reminder_minutes,
      recurrence_rule: 'none',
      rescheduled_from_id: originalTask.id,
    })
    .select('*')
    .single();

  if (newErr) {
    return {
      updatedOriginal: updatedOriginal as Task,
      newTask: null,
      error: newErr.message,
    };
  }

  // Copy sub-activities (starting unchecked) onto the newly rescheduled task
  if (newTask) {
    const { data: origSubs } = await supabase
      .from('task_sub_activities')
      .select('*')
      .eq('task_id', originalTask.id)
      .eq('user_id', userId)
      .order('sort_order', { ascending: true });

    const subs = (origSubs ?? []) as TaskSubActivity[];
    if (subs.length > 0 && subs.every((s) => s.task_id === originalTask.id)) {
      await supabase.from('task_sub_activities').insert(
        subs.map((s, idx) => ({
          user_id: userId,
          task_id: (newTask as Task).id,
          routine_sub_activity_id: s.routine_sub_activity_id,
          title: s.title,
          duration_minutes: s.duration_minutes,
          notes: s.notes,
          is_completed: false,
          completed_at: null,
          sort_order: s.sort_order ?? idx + 1,
        }))
      );
    }
  }

  return {
    updatedOriginal: updatedOriginal as Task,
    newTask: newTask as Task,
    error: null,
  };
}
