import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { addDays, format, parseISO } from 'date-fns';
import { createClient } from '@/lib/supabase/server';
import { ensureUserBootstrapped } from '@/lib/supabase/bootstrap';
import { fetchSubActivitiesForTasks } from '@/lib/supabase/sub-activities';
import { getDateStringInTimezone } from '@/lib/scheduling';
import { DashboardView } from '@/components/dashboard/dashboard-view';
import AppLoading from '@/app/(app)/loading';
import type { Task } from '@/types/database';

async function DashboardLoader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { profile, settings, categories } = await ensureUserBootstrapped(
    supabase,
    user.id,
    (user.user_metadata?.full_name as string) || ''
  );

  const now = new Date();
  const todayStr = getDateStringInTimezone(now, settings?.timezone);
  const todayObj = parseISO(todayStr);
  const fromDate = format(addDays(todayObj, -2), 'yyyy-MM-dd');
  const toDate = format(addDays(todayObj, 7), 'yyyy-MM-dd');

  const [{ data: tasksData, error: tasksError }, { data: decTasksData }] = await Promise.all([
    supabase
      .from('tasks')
      .select('*')
      .eq('user_id', user.id)
      .gte('task_date', fromDate)
      .lte('task_date', toDate)
      .order('task_date', { ascending: true })
      .order('start_time', { ascending: true }),
    supabase
      .from('tasks')
      .select('*')
      .eq('user_id', user.id)
      .gte('task_date', '2026-12-06')
      .lte('task_date', '2026-12-31')
      .order('task_date', { ascending: true }),
  ]);

  const tasks = (tasksData ?? []) as Task[];
  const decTasks = (decTasksData ?? []) as Task[];
  const { data: subActivities, error: subError } = await fetchSubActivitiesForTasks(
    supabase,
    user.id,
    tasks.map((t) => t.id)
  );

  return (
    <DashboardView
      userId={user.id}
      profile={profile}
      settings={settings}
      initialNowIso={now.toISOString()}
      initialCategories={categories}
      initialTasks={tasks}
      initialSubActivities={subActivities}
      initialDecTasks={decTasks}
      loadError={tasksError?.message || subError || null}
    />
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <DashboardLoader />
    </Suspense>
  );
}
