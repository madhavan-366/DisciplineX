import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ensureUserBootstrapped } from '@/lib/supabase/bootstrap';
import { getDateStringInTimezone } from '@/lib/scheduling';
import { ReportView } from '@/components/report/report-view';
import AppLoading from '@/app/(app)/loading';
import type { DailyReflection, Task } from '@/types/database';

async function ReportLoader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { settings } = await ensureUserBootstrapped(
    supabase,
    user.id,
    (user.user_metadata?.full_name as string) || ''
  );

  const now = new Date();
  const todayStr = getDateStringInTimezone(now, settings?.timezone);

  const [{ data: tasks, error: tasksError }, { data: reflection }] = await Promise.all([
    supabase
      .from('tasks')
      .select('*')
      .eq('user_id', user.id)
      .eq('task_date', todayStr)
      .order('start_time', { ascending: true }),
    supabase
      .from('daily_reflections')
      .select('*')
      .eq('user_id', user.id)
      .eq('reflection_date', todayStr)
      .maybeSingle(),
  ]);

  return (
    <ReportView
      userId={user.id}
      settings={settings}
      initialDate={todayStr}
      initialNowIso={now.toISOString()}
      initialTasks={(tasks ?? []) as Task[]}
      initialReflection={(reflection as DailyReflection | null) ?? null}
      loadError={tasksError ? tasksError.message : null}
    />
  );
}

export default function ReportPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <ReportLoader />
    </Suspense>
  );
}
