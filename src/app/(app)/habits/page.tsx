import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ensureUserBootstrapped } from '@/lib/supabase/bootstrap';
import { getDateStringInTimezone } from '@/lib/scheduling';
import { HabitsView } from '@/components/habits/habits-view';
import AppLoading from '@/app/(app)/loading';
import type { Habit, HabitCompletion } from '@/types/database';

async function HabitsLoader() {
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

  const todayStr = getDateStringInTimezone(new Date(), settings?.timezone);

  const [{ data: habits, error: habitsError }, { data: completions }] = await Promise.all([
    supabase
      .from('habits')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_archived', false)
      .order('created_at', { ascending: true }),
    supabase
      .from('habit_completions')
      .select('*')
      .eq('user_id', user.id)
      .order('completed_date', { ascending: false }),
  ]);

  return (
    <HabitsView
      userId={user.id}
      initialDate={todayStr}
      initialHabits={(habits ?? []) as Habit[]}
      initialCompletions={(completions ?? []) as HabitCompletion[]}
      loadError={habitsError ? habitsError.message : null}
    />
  );
}

export default function HabitsPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <HabitsLoader />
    </Suspense>
  );
}
