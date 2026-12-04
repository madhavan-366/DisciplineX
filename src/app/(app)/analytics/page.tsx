import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ensureUserBootstrapped } from '@/lib/supabase/bootstrap';
import { getDateStringInTimezone } from '@/lib/scheduling';
import { AnalyticsView } from '@/components/analytics/analytics-view';
import AppLoading from '@/app/(app)/loading';
import type { Task } from '@/types/database';

async function AnalyticsLoader() {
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

  const { data: tasks, error: tasksError } = await supabase
    .from('tasks')
    .select('*')
    .eq('user_id', user.id)
    .order('task_date', { ascending: true });

  return (
    <AnalyticsView
      tasks={(tasks ?? []) as Task[]}
      initialDate={todayStr}
      initialNowIso={now.toISOString()}
      timezone={settings?.timezone ?? null}
      loadError={tasksError ? tasksError.message : null}
    />
  );
}

export default function AnalyticsPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <AnalyticsLoader />
    </Suspense>
  );
}
