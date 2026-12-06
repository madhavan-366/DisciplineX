import type { SupabaseClient } from '@supabase/supabase-js';
import type { TaskSubActivity } from '@/types/database';

export interface SubActivityDraft {
  id?: string;
  title: string;
  duration_minutes?: number | null;
  notes?: string | null;
  sort_order?: number;
}

const TASK_ID_CHUNK_SIZE = 80;

export async function fetchSubActivitiesForTasks(
  supabase: SupabaseClient,
  userId: string,
  taskIds: string[]
): Promise<{ data: TaskSubActivity[]; error: string | null; schemaMissing: boolean }> {
  if (taskIds.length === 0) {
    return { data: [], error: null, schemaMissing: false };
  }

  const allRows: TaskSubActivity[] = [];

  for (let i = 0; i < taskIds.length; i += TASK_ID_CHUNK_SIZE) {
    const chunk = taskIds.slice(i, i + TASK_ID_CHUNK_SIZE);
    const { data, error } = await supabase
      .from('task_sub_activities')
      .select('*')
      .eq('user_id', userId)
      .in('task_id', chunk)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) {
      const schemaMissing =
        error.code === 'PGRST205' ||
        error.code === '42P01' ||
        error.message.includes('task_sub_activities');
      return {
        data: [],
        error: schemaMissing ? null : error.message,
        schemaMissing,
      };
    }

    if (data) {
      allRows.push(...(data as TaskSubActivity[]));
    }
  }

  allRows.sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return String(a.created_at ?? '').localeCompare(String(b.created_at ?? ''));
  });

  return { data: allRows, error: null, schemaMissing: false };
}

async function markParentTaskRoutineExceptionIfLinked(
  supabase: SupabaseClient,
  userId: string,
  taskId: string
) {
  await supabase
    .from('tasks')
    .update({ is_routine_exception: true })
    .eq('id', taskId)
    .eq('user_id', userId)
    .not('routine_id', 'is', null);
}

/**
 * Adds a new sub-activity to a daily main activity.
 */
export async function addTaskSubActivity(
  supabase: SupabaseClient,
  userId: string,
  taskId: string,
  input: SubActivityDraft,
  nextSortOrder: number
): Promise<{ subActivity: TaskSubActivity | null; error: string | null }> {
  const { data, error } = await supabase
    .from('task_sub_activities')
    .insert({
      user_id: userId,
      task_id: taskId,
      title: input.title.trim(),
      duration_minutes: input.duration_minutes ?? null,
      notes: input.notes?.trim() || null,
      is_completed: false,
      completed_at: null,
      sort_order: nextSortOrder,
    })
    .select('*')
    .single();

  if (error) {
    return { subActivity: null, error: error.message };
  }

  await markParentTaskRoutineExceptionIfLinked(supabase, userId, taskId);
  return { subActivity: data as TaskSubActivity, error: null };
}

/**
 * Edits an existing daily sub-activity (title, optional duration, notes).
 */
export async function updateTaskSubActivity(
  supabase: SupabaseClient,
  userId: string,
  subActivityId: string,
  taskId: string,
  input: SubActivityDraft
): Promise<{ subActivity: TaskSubActivity | null; error: string | null }> {
  const { data, error } = await supabase
    .from('task_sub_activities')
    .update({
      title: input.title.trim(),
      duration_minutes: input.duration_minutes ?? null,
      notes: input.notes?.trim() || null,
    })
    .eq('id', subActivityId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error) {
    return { subActivity: null, error: error.message };
  }

  await markParentTaskRoutineExceptionIfLinked(supabase, userId, taskId);
  return { subActivity: data as TaskSubActivity, error: null };
}

/**
 * Deletes a daily sub-activity.
 */
export async function deleteTaskSubActivity(
  supabase: SupabaseClient,
  userId: string,
  subActivityId: string,
  taskId: string
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('task_sub_activities')
    .delete()
    .eq('id', subActivityId)
    .eq('user_id', userId);

  if (error) {
    return { error: error.message };
  }

  await markParentTaskRoutineExceptionIfLinked(supabase, userId, taskId);
  return { error: null };
}

/**
 * Manually toggles completion for a single sub-activity.
 * NEVER auto-completes the parent main activity.
 */
export async function toggleTaskSubActivityCompletion(
  supabase: SupabaseClient,
  userId: string,
  subActivityId: string,
  isCompleted: boolean
): Promise<{ subActivity: TaskSubActivity | null; error: string | null }> {
  const { data, error } = await supabase
    .from('task_sub_activities')
    .update({
      is_completed: isCompleted,
      completed_at: isCompleted ? new Date().toISOString() : null,
    })
    .eq('id', subActivityId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error) {
    return { subActivity: null, error: error.message };
  }

  return { subActivity: data as TaskSubActivity, error: null };
}

/**
 * Persists a new ordering of sub-activities within a main activity.
 */
export async function reorderTaskSubActivities(
  supabase: SupabaseClient,
  userId: string,
  taskId: string,
  orderedIds: string[]
): Promise<{ error: string | null }> {
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from('task_sub_activities')
        .update({ sort_order: index + 1 })
        .eq('id', id)
        .eq('task_id', taskId)
        .eq('user_id', userId)
    )
  );

  const firstErr = results.find((r) => r.error)?.error;
  if (firstErr) {
    return { error: firstErr.message };
  }

  await markParentTaskRoutineExceptionIfLinked(supabase, userId, taskId);
  return { error: null };
}

/**
 * Replaces/syncs the sub-activities list for a single task (used by TaskFormDialog),
 * preserving completion status & timestamps on existing sub-activities.
 */
export async function syncTaskSubActivities(
  supabase: SupabaseClient,
  userId: string,
  taskId: string,
  drafts: SubActivityDraft[]
): Promise<{ subActivities: TaskSubActivity[]; error: string | null }> {
  const { data: existingRows, error: fetchErr } = await supabase
    .from('task_sub_activities')
    .select('*')
    .eq('task_id', taskId)
    .eq('user_id', userId);

  if (fetchErr) {
    return { subActivities: [], error: fetchErr.message };
  }

  const existing = (existingRows ?? []) as TaskSubActivity[];
  const existingMap = new Map(existing.map((s) => [s.id, s]));
  const keptIds = new Set(drafts.map((d) => d.id).filter(Boolean) as string[]);

  const idsToDelete = existing.filter((s) => !keptIds.has(s.id)).map((s) => s.id);
  if (idsToDelete.length > 0) {
    const { error: delErr } = await supabase
      .from('task_sub_activities')
      .delete()
      .eq('user_id', userId)
      .eq('task_id', taskId)
      .in('id', idsToDelete);
    if (delErr) {
      return { subActivities: [], error: delErr.message };
    }
  }

  const resultRows: TaskSubActivity[] = [];
  for (let i = 0; i < drafts.length; i++) {
    const draft = drafts[i];
    const cleanTitle = draft.title.trim();
    if (!cleanTitle) continue;
    const sortOrder = i + 1;

    if (draft.id && existingMap.has(draft.id)) {
      const { data: updated, error: updErr } = await supabase
        .from('task_sub_activities')
        .update({
          title: cleanTitle,
          duration_minutes: draft.duration_minutes ?? null,
          notes: draft.notes?.trim() || null,
          sort_order: sortOrder,
        })
        .eq('id', draft.id)
        .eq('task_id', taskId)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (updErr) return { subActivities: [], error: updErr.message };
      if (updated) resultRows.push(updated as TaskSubActivity);
    } else {
      const { data: inserted, error: insErr } = await supabase
        .from('task_sub_activities')
        .insert({
          user_id: userId,
          task_id: taskId,
          title: cleanTitle,
          duration_minutes: draft.duration_minutes ?? null,
          notes: draft.notes?.trim() || null,
          is_completed: false,
          completed_at: null,
          sort_order: sortOrder,
        })
        .select('*')
        .single();
      if (insErr) return { subActivities: [], error: insErr.message };
      if (inserted) resultRows.push(inserted as TaskSubActivity);
    }
  }

  return { subActivities: resultRows, error: null };
}
