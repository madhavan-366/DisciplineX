import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_CATEGORIES_SEED } from '@/lib/constants';
import type { Profile, TaskCategoryItem, UserSettings } from '@/types/database';

/**
 * Ensures the authenticated user has profile, user_settings, and default personal categories.
 * Safe and idempotent across concurrent requests; relies on RLS for strict user isolation.
 * Gracefully handles environments where migration 000003 (task_categories) has not yet been applied.
 */
export async function ensureUserBootstrapped(
  supabase: SupabaseClient,
  userId: string,
  fullNameFallback = ''
): Promise<{
  profile: Profile | null;
  settings: UserSettings | null;
  categories: TaskCategoryItem[];
  categoriesSchemaReady: boolean;
}> {
  const [
    { data: existingProfile },
    { data: existingSettings },
    { data: existingCategories, error: catError },
  ] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
    supabase
      .from('task_categories')
      .select('*')
      .eq('user_id', userId)
      .order('is_default', { ascending: false })
      .order('name', { ascending: true }),
  ]);

  let profile = existingProfile as Profile | null;
  let settings = existingSettings as UserSettings | null;
  let categories = (existingCategories ?? []) as TaskCategoryItem[];
  const categoriesSchemaReady = !catError;

  if (!profile) {
    const { data: created } = await supabase
      .from('profiles')
      .upsert(
        {
          id: userId,
          full_name: fullNameFallback,
        },
        { onConflict: 'id', ignoreDuplicates: true }
      )
      .select('*')
      .maybeSingle();

    if (created) {
      profile = created as Profile;
    } else {
      const { data: fetched } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();
      profile = fetched as Profile | null;
    }
  }

  if (!settings) {
    const { data: createdSettings } = await supabase
      .from('user_settings')
      .upsert(
        {
          user_id: userId,
        },
        { onConflict: 'user_id', ignoreDuplicates: true }
      )
      .select('*')
      .maybeSingle();

    if (createdSettings) {
      settings = createdSettings as UserSettings;
    } else {
      const { data: fetchedSettings } = await supabase
        .from('user_settings')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      settings = fetchedSettings as UserSettings | null;
    }
  }

  if (categoriesSchemaReady && categories.length === 0) {
    const rows = DEFAULT_CATEGORIES_SEED.map((c) => ({
      user_id: userId,
      name: c.name,
      color_hex: c.color_hex,
      is_default: true,
    }));
    await supabase.from('task_categories').upsert(rows, {
      onConflict: 'user_id,name',
      ignoreDuplicates: true,
    });

    const { data: refreshed } = await supabase
      .from('task_categories')
      .select('*')
      .eq('user_id', userId)
      .order('is_default', { ascending: false })
      .order('name', { ascending: true });
    categories = (refreshed ?? []) as TaskCategoryItem[];
  }

  return { profile, settings, categories, categoriesSchemaReady };
}
