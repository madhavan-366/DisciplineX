import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ensureUserBootstrapped } from '@/lib/supabase/bootstrap';
import { OnboardingForm } from '@/components/onboarding-form';
import AppLoading from '@/app/(app)/loading';

async function OnboardingContent() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { profile } = await ensureUserBootstrapped(
    supabase,
    user.id,
    (user.user_metadata?.full_name as string) || ''
  );

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-background">
      <OnboardingForm userId={user.id} initialProfile={profile} />
    </main>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <OnboardingContent />
    </Suspense>
  );
}
