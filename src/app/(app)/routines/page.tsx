import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ensureUserBootstrapped } from '@/lib/supabase/bootstrap';
import { getDateStringInTimezone } from '@/lib/scheduling';
import { RoutinesView } from '@/components/routines/routines-view';
import AppLoading from '@/app/(app)/loading';
import type {
  Routine,
  RoutineActivity,
  RoutineSubActivity,
  Task,
} from '@/types/database';

function isMissingSchemaError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  if (
    error.code === 'PGRST205' ||
    error.code === 'PGRST204' ||
    error.code === '42P01' ||
    error.code === '42703'
  ) {
    return true;
  }
  const msg = (error.message ?? '').toLowerCase();
  return (
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the')
  );
}

async function RoutinesLoader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { settings, categories, categoriesSchemaReady } = await ensureUserBootstrapped(
    supabase,
    user.id,
    (user.user_metadata?.full_name as string) || ''
  );

  const todayStr = getDateStringInTimezone(new Date(), settings?.timezone);

  const [
    { data: routines, error: routinesError },
    { data: activities, error: activitiesError },
    { data: routineSubs, error: routineSubsError },
    { data: tasks, error: tasksError },
    { error: taskSubSchemaErr },
  ] = await Promise.all([
    supabase
      .from('routines')
      .select('*')
      .eq('user_id', user.id)
      .order('start_date', { ascending: false }),
    supabase
      .from('routine_activities')
      .select('*')
      .eq('user_id', user.id)
      .order('sort_order', { ascending: true }),
    supabase
      .from('routine_sub_activities')
      .select('*')
      .eq('user_id', user.id)
      .order('sort_order', { ascending: true }),
    supabase
      .from('tasks')
      .select('*')
      .eq('user_id', user.id)
      .not('routine_id', 'is', null)
      .order('task_date', { ascending: true })
      .order('start_time', { ascending: true }),
    supabase
      .from('task_sub_activities')
      .select('id')
      .eq('user_id', user.id)
      .limit(1),
  ]);

  const errors = [
    routinesError,
    activitiesError,
    routineSubsError,
    tasksError,
    taskSubSchemaErr,
  ].filter(Boolean);

  const schemaMissing =
    !categoriesSchemaReady || errors.some((e) => isMissingSchemaError(e));
  const nonSchemaError = errors.find((e) => !isMissingSchemaError(e));

  return (
    <RoutinesView
      userId={user.id}
      settings={settings}
      todayStr={todayStr}
      initialCategories={categories}
      initialRoutines={(routines ?? []) as Routine[]}
      initialActivities={(activities ?? []) as RoutineActivity[]}
      initialRoutineSubActivities={(routineSubs ?? []) as RoutineSubActivity[]}
      initialTasks={(tasks ?? []) as Task[]}
      schemaMissing={schemaMissing}
      loadError={
        !schemaMissing && nonSchemaError
          ? 'Unable to load your routine data right now. Please refresh or check your connection.'
          : null
      }
    />
  );
}

export default function RoutinesPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <RoutinesLoader />
    </Suspense>
  );
}
