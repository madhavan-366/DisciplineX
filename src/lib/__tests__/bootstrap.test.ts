import { describe, expect, it, vi } from 'vitest';
import { ensureUserBootstrapped } from '@/lib/supabase/bootstrap';
import type { SupabaseClient } from '@supabase/supabase-js';

describe('ensureUserBootstrapped resilience', () => {
  it('gracefully handles missing task_categories table (PGRST205) without crashing or retrying upsert', async () => {
    const upsertSpy = vi.fn();

    const mockSupabase = {
      from: vi.fn((table: string) => {
        const builder: Record<string, unknown> = {
          select: vi.fn(() => builder),
          eq: vi.fn(() => builder),
          order: vi.fn(() => builder),
          upsert: vi.fn((...args: unknown[]) => {
            upsertSpy(table, ...args);
            return builder;
          }),
          maybeSingle: vi.fn(async () => {
            if (table === 'profiles') {
              return { data: { id: 'u1', full_name: 'Alex' }, error: null };
            }
            if (table === 'user_settings') {
              return { data: { user_id: 'u1', theme: 'light' }, error: null };
            }
            return { data: null, error: null };
          }),
          then: (resolve: (val: { data: unknown; error: unknown }) => void) => {
            if (table === 'task_categories') {
              return Promise.resolve({
                data: null,
                error: { code: 'PGRST205', message: "Could not find the table 'public.task_categories'" },
              }).then(resolve);
            }
            return Promise.resolve({ data: [], error: null }).then(resolve);
          },
        };
        return builder;
      }),
    } as unknown as SupabaseClient;

    const result = await ensureUserBootstrapped(mockSupabase, 'u1', 'Alex');
    expect(result.profile?.full_name).toBe('Alex');
    expect(result.settings?.theme).toBe('light');
    expect(result.categories).toEqual([]);
    expect(result.categoriesSchemaReady).toBe(false);
    // Must not attempt upsert on task_categories when table is missing
    expect(upsertSpy).not.toHaveBeenCalled();
  });
});
