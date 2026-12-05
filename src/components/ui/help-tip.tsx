'use client';

import { useEffect, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface HelpTipProps {
  title: string;
  description: string;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

export function HelpTip({
  title,
  description,
  align = 'left',
  className,
}: HelpTipProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div className={cn('relative inline-flex items-center', className)} ref={containerRef}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`Help: ${title}`}
        aria-expanded={open}
        className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full text-muted-foreground hover:text-primary hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={title}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'absolute top-full mt-1.5 w-64 sm:w-72 rounded-xl border border-border bg-popover text-popover-foreground shadow-lg z-50 p-3 text-left space-y-1',
            align === 'right'
              ? 'right-0'
              : align === 'center'
                ? 'left-1/2 -translate-x-1/2'
                : 'left-0'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-foreground leading-snug">{title}</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close help tip"
              className="text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">{description}</p>
        </div>
      )}
    </div>
  );
}
