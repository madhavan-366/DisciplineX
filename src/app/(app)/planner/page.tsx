import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { addDays, format, parseISO } from 'date-fns';
import { createClient } from '@/lib/supabase/server';
import { ensureUserBootstrapped } from '@/lib/supabase/bootstrap';
import { getDateStringInTimezone } from '@/lib/scheduling';
import { PlannerView } from '@/components/planner/planner-view';
import AppLoading from '@/app/(app)/loading';
import type { DailyGoal, Task } from '@/types/database';

async function PlannerLoader() {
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
  const todayObj = parseISO(todayStr);
  const fromDate = format(addDays(todayObj, -1), 'yyyy-MM-dd');
  const toDate = format(addDays(todayObj, 2), 'yyyy-MM-dd');

  const [{ data: tasksData, error: tasksError }, { data: goalData }] = await Promise.all([
    supabase
      .from('tasks')
      .select('*')
      .eq('user_id', user.id)
      .gte('task_date', fromDate)
      .lte('task_date', toDate)
      .order('task_date', { ascending: true })
      .order('start_time', { ascending: true }),
    supabase
      .from('daily_goals')
      .select('*')
      .eq('user_id', user.id)
      .eq('goal_date', todayStr)
      .maybeSingle(),
  ]);

  return (
    <PlannerView
      userId={user.id}
      settings={settings}
      initialDate={todayStr}
      initialNowIso={now.toISOString()}
      initialCategories={categories}
      initialTasks={(tasksData ?? []) as Task[]}
      initialGoal={(goalData as DailyGoal | null) ?? null}
      loadError={tasksError ? tasksError.message : null}
    />
  );
}

export default function PlannerPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <PlannerLoader />
    </Suspense>
  );
}
