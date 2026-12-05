'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  BarChart3,
  BookOpen,
  Calendar,
  CalendarClock,
  CalendarDays,
  Coffee,
  FileText,
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
  Repeat,
  Settings,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { NotificationCenter } from '@/components/notification-center';
import { ThemeSwitcherMenu, type ThemeChoice } from '@/components/theme-toggle';
import { OnboardingWalkthrough } from '@/components/help/onboarding-walkthrough';
import type { Profile, UserSettings } from '@/types/database';

const PRIMARY_NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/planner', label: 'Daily Planner', icon: CalendarDays },
  { href: '/routines', label: 'Monthly Routine', icon: Repeat },
  { href: '/calendar', label: 'Calendar', icon: Calendar },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

const SECONDARY_NAV_ITEMS = [
  { href: '/habits', label: 'Habits', icon: Flame },
  { href: '/report', label: 'Daily Report', icon: FileText },
  { href: '/help', label: 'Help & Guide', icon: BookOpen },
] as const;

interface AppShellProps {
  userId: string;
  userEmail: string;
  profile: Profile | null;
  settings: UserSettings | null;
  children: React.ReactNode;
}

export function AppShell({
  userId,
  userEmail,
  profile,
  settings,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { setTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const initializedThemeRef = useRef(false);

  useEffect(() => {
    if (initializedThemeRef.current) return;
    initializedThemeRef.current = true;

    // Only hydrate from DB when the browser has no saved theme preference yet.
    // Prevents stale server settings from reverting user-selected theme switches.
    try {
      const stored = window.localStorage.getItem('theme');
      if (!stored && settings?.theme) {
        setTheme(settings.theme);
      }
    } catch {
      if (settings?.theme) {
        setTheme(settings.theme);
      }
    }
  }, [settings?.theme, setTheme]);

  async function handleSelectTheme(nextTheme: ThemeChoice) {
    setTheme(nextTheme);
    const supabase = createClient();
    const { error } = await supabase
      .from('user_settings')
      .upsert({ user_id: userId, theme: nextTheme }, { onConflict: 'user_id' });
    if (error) {
      toast.error(`Theme updated locally, but failed to sync: ${error.message}`);
      return;
    }
    router.refresh();
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    toast.success('Signed out');
    router.push('/login');
    router.refresh();
  }

  const displayName = profile?.full_name?.trim() || userEmail.split('@')[0] || 'User';
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-border bg-card">
        <div className="flex h-16 items-center gap-2.5 px-5 border-b border-border">
          <div className="h-8 w-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center">
            <Coffee className="h-4 w-4" />
          </div>
          <div>
            <span className="font-semibold tracking-tight text-base block leading-none">
              DisciplineX
            </span>
            <span className="text-[11px] text-muted-foreground">Daily Productivity</span>
          </div>
        </div>

        <nav className="flex-1 p-3 overflow-y-auto space-y-5" aria-label="Main navigation">
          <div className="space-y-1">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>

          <div className="space-y-1 pt-3 border-t border-border">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Consistency &amp; Review
            </p>
            {SECONDARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        <div className="border-t border-border p-3 space-y-2">
          <div className="rounded-lg bg-secondary/70 px-3 py-2.5 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-foreground">
              <CalendarClock className="h-3.5 w-3.5 text-primary" />
              <span>Daily Focus Target</span>
            </div>
            <p className="text-muted-foreground mt-0.5 tabular-nums">
              {profile?.preferred_daily_study_hours ?? 6}h target ·{' '}
              {profile?.daily_wake_time?.slice(0, 5) ?? '06:30'}–
              {profile?.daily_sleep_time?.slice(0, 5) ?? '23:00'}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleLogout}
            className="w-full justify-start text-muted-foreground hover:text-destructive"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 h-16 border-b border-border bg-card/85 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="h-4 w-4" />
            </Button>
            <Link href="/dashboard" className="lg:hidden flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-primary text-primary-foreground flex items-center justify-center">
                <Coffee className="h-3.5 w-3.5" />
              </div>
              <span className="font-semibold tracking-tight text-sm">DisciplineX</span>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <ThemeSwitcherMenu onSelectTheme={handleSelectTheme} />

            <NotificationCenter userId={userId} settings={settings} />

            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-accent transition-colors cursor-pointer"
                aria-label="Profile menu"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                  {initials}
                </span>
                <span className="hidden sm:inline max-w-[130px] truncate">{displayName}</span>
              </button>

              {profileMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setProfileMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-56 rounded-xl border border-border bg-card shadow-lg z-50 p-1.5">
                    <div className="px-3 py-2 border-b border-border mb-1">
                      <p className="text-xs font-semibold truncate">{displayName}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{userEmail}</p>
                    </div>
                    <Link
                      href="/settings"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs hover:bg-accent transition-colors"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      Profile &amp; Settings
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div
              className="fixed inset-0 bg-black/60 dark:bg-black/75 backdrop-blur-[2px]"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="fixed inset-y-0 left-0 w-72 bg-card border-r border-border p-4 flex flex-col z-10">
              <div className="flex items-center justify-between pb-4 border-b border-border">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center">
                    <Coffee className="h-4 w-4" />
                  </div>
                  <span className="font-semibold tracking-tight">DisciplineX</span>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <nav className="flex-1 space-y-1 py-4 overflow-y-auto">
                {[...PRIMARY_NAV_ITEMS, ...SECONDARY_NAV_ITEMS].map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                        active
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
              <div className="border-t border-border pt-3">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleLogout}
                  className="w-full justify-start text-destructive"
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto pb-20 lg:pb-8">
          {children}
        </main>

        <OnboardingWalkthrough userId={userId} />

        {/* Mobile Bottom Quick Nav */}
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border bg-card/95 backdrop-blur-md grid grid-cols-5 h-15"
        >
          {[
            { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
            { href: '/planner', label: 'Planner', icon: CalendarDays },
            { href: '/routines', label: 'Routine', icon: Repeat },
            { href: '/calendar', label: 'Calendar', icon: Calendar },
            { href: '/analytics', label: 'Analytics', icon: BarChart3 },
          ].map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
                  active ? 'text-primary' : 'text-muted-foreground'
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
