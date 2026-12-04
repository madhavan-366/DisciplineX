import { describe, expect, it } from 'vitest';
import {
  isAuthEntryRoute,
  isPublicRoute,
  sanitizeRedirectPath,
} from '@/lib/auth-utils';

describe('auth utilities & open-redirect protection', () => {
  it('allows valid internal relative redirect paths', () => {
    expect(sanitizeRedirectPath('/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectPath('/routines')).toBe('/routines');
    expect(sanitizeRedirectPath('/calendar')).toBe('/calendar');
    expect(sanitizeRedirectPath('/planner?date=2026-12-04')).toBe('/planner?date=2026-12-04');
  });

  it('rejects external URLs, protocol-relative URLs, and control-character smuggling', () => {
    expect(sanitizeRedirectPath(null)).toBe('/dashboard');
    expect(sanitizeRedirectPath('')).toBe('/dashboard');
    expect(sanitizeRedirectPath('https://evil.com')).toBe('/dashboard');
    expect(sanitizeRedirectPath('http://evil.com/login')).toBe('/dashboard');
    expect(sanitizeRedirectPath('//evil.com')).toBe('/dashboard');
    expect(sanitizeRedirectPath('/\\evil.com')).toBe('/dashboard');
    expect(sanitizeRedirectPath('javascript:alert(1)')).toBe('/dashboard');
    expect(sanitizeRedirectPath('/dashboard\nLocation: evil')).toBe('/dashboard');
    expect(sanitizeRedirectPath('/')).toBe('/dashboard');
  });

  it('correctly classifies public and auth-entry routes vs protected routes', () => {
    expect(isPublicRoute('/')).toBe(true);
    expect(isPublicRoute('/login')).toBe(true);
    expect(isPublicRoute('/signup')).toBe(true);
    expect(isPublicRoute('/forgot-password')).toBe(true);
    expect(isPublicRoute('/reset-password')).toBe(true);
    expect(isPublicRoute('/auth/callback')).toBe(true);

    expect(isPublicRoute('/dashboard')).toBe(false);
    expect(isPublicRoute('/planner')).toBe(false);
    expect(isPublicRoute('/routines')).toBe(false);
    expect(isPublicRoute('/calendar')).toBe(false);
    expect(isPublicRoute('/analytics')).toBe(false);
    expect(isPublicRoute('/habits')).toBe(false);
    expect(isPublicRoute('/report')).toBe(false);
    expect(isPublicRoute('/settings')).toBe(false);
    expect(isPublicRoute('/onboarding')).toBe(false);

    expect(isAuthEntryRoute('/login')).toBe(true);
    expect(isAuthEntryRoute('/signup')).toBe(true);
    expect(isAuthEntryRoute('/forgot-password')).toBe(true);
    expect(isAuthEntryRoute('/reset-password')).toBe(false);
    expect(isAuthEntryRoute('/dashboard')).toBe(false);
  });
});
