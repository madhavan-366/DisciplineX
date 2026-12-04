const PUBLIC_ROUTES = [
  '/',
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/auth/callback',
];

const AUTH_ENTRY_ROUTES = ['/login', '/signup', '/forgot-password'];

/**
 * Sanitizes post-auth redirect targets to prevent open-redirect vulnerabilities.
 * Only permits single-leading-slash relative paths on the same origin.
 */
export function sanitizeRedirectPath(
  rawNext: string | null | undefined,
  fallback = '/dashboard'
): string {
  if (!rawNext) return fallback;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  // Reject control characters or encoded backslashes/slashes attempting protocol smuggling
  if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) return fallback;
  if (trimmed === '/') return fallback;
  return trimmed;
}

export function isPublicRoute(pathname: string): boolean {
  if (pathname === '/') return true;
  return PUBLIC_ROUTES.some(
    (route) => route !== '/' && (pathname === route || pathname.startsWith(`${route}/`))
  );
}

export function isAuthEntryRoute(pathname: string): boolean {
  return AUTH_ENTRY_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
}
