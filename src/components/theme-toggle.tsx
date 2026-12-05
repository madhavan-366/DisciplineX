'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTheme } from 'next-themes';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type ThemeChoice = 'light' | 'dark' | 'system';

const emptySubscribe = () => () => {};

const THEME_OPTIONS: Array<{
  value: ThemeChoice;
  label: string;
  icon: typeof Sun;
}> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

interface ThemeSwitcherMenuProps {
  onSelectTheme?: (nextTheme: ThemeChoice) => void | Promise<void>;
  align?: 'left' | 'right';
}

export function ThemeSwitcherMenu({
  onSelectTheme,
  align = 'right',
}: ThemeSwitcherMenuProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const activeChoice: ThemeChoice = mounted
    ? ((theme as ThemeChoice) || 'system')
    : 'system';

  function handleSelect(choice: ThemeChoice) {
    setTheme(choice);
    setOpen(false);
    void onSelectTheme?.(choice);
  }

  return (
    <div className="relative" ref={containerRef}>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Select theme"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Sun className="h-4 w-4 hidden dark:block" />
        <Moon className="h-4 w-4 block dark:hidden" />
      </Button>

      {open && (
        <div
          role="menu"
          aria-label="Theme options"
          className={cn(
            'absolute mt-2 w-44 rounded-xl border border-border bg-popover text-popover-foreground shadow-lg z-50 p-1.5 space-y-0.5',
            align === 'right' ? 'right-0' : 'left-0'
          )}
        >
          <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Appearance
          </p>
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const isActive = activeChoice === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                onClick={() => handleSelect(opt.value)}
                className={cn(
                  'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  isActive
                    ? 'bg-accent text-accent-foreground'
                    : 'text-popover-foreground hover:bg-accent/60'
                )}
              >
                <span className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5" />
                  <span>{opt.label}</span>
                  {opt.value === 'system' && mounted && (
                    <span className="text-[10px] text-muted-foreground capitalize">
                      ({resolvedTheme ?? 'light'})
                    </span>
                  )}
                </span>
                {isActive && <Check className="h-3.5 w-3.5 text-primary" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
