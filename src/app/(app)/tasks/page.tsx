import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ensureUserBootstrapped } from '@/lib/supabase/bootstrap';
import { fetchSubActivitiesForTasks } from '@/lib/supabase/sub-activities';
import { getDateStringInTimezone } from '@/lib/scheduling';
import { TasksView } from '@/components/tasks/tasks-view';
import AppLoading from '@/app/(app)/loading';
import type { Task } from '@/types/database';

async function TasksLoader() {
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

  const now = new Date();
  const todayStr = getDateStringInTimezone(now, settings?.timezone);

  const { data: tasksData, error: tasksError } = await supabase
    .from('tasks')
    .select('*')
    .eq('user_id', user.id)
    .order('task_date', { ascending: true })
    .order('start_time', { ascending: true });

  const tasks = (tasksData ?? []) as Task[];
  const { data: subActivities, error: subError } = await fetchSubActivitiesForTasks(
    supabase,
    user.id,
    tasks.map((t) => t.id)
  );

  return (
    <TasksView
      userId={user.id}
      settings={settings}
      initialDate={todayStr}
      initialNowIso={now.toISOString()}
      initialCategories={categories}
      initialTasks={tasks}
      initialSubActivities={subActivities}
      loadError={tasksError?.message || subError || null}
    />
  );
}

export default function TasksPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <TasksLoader />
    </Suspense>
  );
}
