import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ensureUserBootstrapped } from '@/lib/supabase/bootstrap';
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

  return (
    <TasksView
      userId={user.id}
      settings={settings}
      initialDate={todayStr}
      initialNowIso={now.toISOString()}
      initialCategories={categories}
      initialTasks={(tasksData ?? []) as Task[]}
      loadError={tasksError ? tasksError.message : null}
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
