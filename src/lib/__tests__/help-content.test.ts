import { describe, expect, it } from 'vitest';
import { HELP_SECTIONS, filterHelpSections } from '@/lib/help-content';
import {
  WALKTHROUGH_STEPS,
  getWalkthroughStorageKey,
} from '@/components/help/onboarding-walkthrough';

describe('Help Center content, search filtering & walkthrough steps', () => {
  it('contains all 12 required Help Center sections with complete plain-English guidance', () => {
    expect(HELP_SECTIONS.map((s) => s.id)).toEqual([
      'getting-started',
      'understanding-dashboard',
      'creating-first-activity',
      'adding-sub-activities',
      'creating-weekly-routines',
      'generating-monthly-schedules',
      'using-calendar',
      'tracking-completion',
      'understanding-analytics',
      'managing-categories',
      'changing-appearance',
      'troubleshooting',
    ]);

    for (const sec of HELP_SECTIONS) {
      expect(sec.steps.length).toBeGreaterThanOrEqual(2);
      expect(sec.whatItIs.length).toBeGreaterThan(10);
      expect(sec.example.length).toBeGreaterThan(10);
    }
  });

  it('filters Help Center sections accurately by keyword and resets cleanly on blank query', () => {
    expect(filterHelpSections(HELP_SECTIONS, '')).toHaveLength(12);
    expect(filterHelpSections(HELP_SECTIONS, '   ')).toHaveLength(12);

    const heatmapMatches = filterHelpSections(HELP_SECTIONS, 'heatmap');
    expect(heatmapMatches.map((s) => s.id)).toContain('understanding-analytics');

    const themeMatches = filterHelpSections(HELP_SECTIONS, 'dark mode');
    expect(themeMatches.map((s) => s.id)).toContain('changing-appearance');

    const noMatches = filterHelpSections(HELP_SECTIONS, 'xyznonexistentterm123');
    expect(noMatches).toHaveLength(0);
  });

  it('provides all 8 guided interactive walkthrough steps and user-scoped storage key', () => {
    expect(WALKTHROUGH_STEPS).toHaveLength(8);
    expect(WALKTHROUGH_STEPS.map((s) => s.id)).toEqual([
      'dashboard',
      'first-activity',
      'sub-activities',
      'time-duration',
      'weekly-routine',
      'monthly-schedule',
      'completion',
      'analytics',
    ]);
    expect(getWalkthroughStorageKey('user-123')).toBe('disciplinex_walkthrough_v1_user-123');
  });
});
