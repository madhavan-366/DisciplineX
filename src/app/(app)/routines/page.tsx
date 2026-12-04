import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ensureUserBootstrapped } from '@/lib/supabase/bootstrap';
import { getDateStringInTimezone } from '@/lib/scheduling';
import { RoutinesView } from '@/components/routines/routines-view';
import AppLoading from '@/app/(app)/loading';
import type { Routine, RoutineActivity, Task } from '@/types/database';

async function RoutinesLoader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { settings, categories } = await ensureUserBootstrapped(
    supabase,
    user.id,
    (user.user_metadata?.full_name as string) || ''
  );

  const todayStr = getDateStringInTimezone(new Date(), settings?.timezone);

  const [
    { data: routines, error: routinesError },
    { data: activities, error: activitiesError },
    { data: tasks, error: tasksError },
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
      .from('tasks')
      .select('*')
      .eq('user_id', user.id)
      .not('routine_id', 'is', null)
      .order('task_date', { ascending: true })
      .order('start_time', { ascending: true }),
  ]);

  const firstError = routinesError || activitiesError || tasksError;
  const schemaMissing = Boolean(
    firstError &&
      (firstError.code === 'PGRST205' ||
        firstError.code === '42703' ||
        firstError.message.includes('routines') ||
        firstError.message.includes('routine_id'))
  );

  return (
    <RoutinesView
      userId={user.id}
      settings={settings}
      todayStr={todayStr}
      initialCategories={categories}
      initialRoutines={(routines ?? []) as Routine[]}
      initialActivities={(activities ?? []) as RoutineActivity[]}
      initialTasks={(tasks ?? []) as Task[]}
      schemaMissing={schemaMissing}
      loadError={!schemaMissing && firstError ? firstError.message : null}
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
