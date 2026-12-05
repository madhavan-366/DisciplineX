import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { HelpCenterView } from '@/components/help/help-center-view';
import AppLoading from '@/app/(app)/loading';

async function HelpLoader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  return <HelpCenterView />;
}

export default function HelpPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <HelpLoader />
    </Suspense>
  );
}
