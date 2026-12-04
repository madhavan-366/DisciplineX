import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ensureUserBootstrapped } from '@/lib/supabase/bootstrap';
import { SettingsView } from '@/components/settings/settings-view';
import AppLoading from '@/app/(app)/loading';

async function SettingsLoader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { profile, settings, categories, categoriesSchemaReady } = await ensureUserBootstrapped(
    supabase,
    user.id,
    (user.user_metadata?.full_name as string) || ''
  );

  return (
    <SettingsView
      userId={user.id}
      userEmail={user.email ?? ''}
      initialProfile={profile}
      initialSettings={settings}
      initialCategories={categories}
      categoriesSchemaReady={categoriesSchemaReady}
    />
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <SettingsLoader />
    </Suspense>
  );
}
