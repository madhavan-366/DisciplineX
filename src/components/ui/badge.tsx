import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        secondary: 'border-transparent bg-secondary text-secondary-foreground',
        outline: 'border-border text-foreground',
        success:
          'border-[#B8CEB8] bg-[#E8F1E8] text-[#325232] dark:border-[#22C55E]/35 dark:bg-[#22C55E]/15 dark:text-[#4ADE80]',
        warning:
          'border-[#E5CCA8] bg-[#F8EFE0] text-[#8B5319] dark:border-[#F59E0B]/35 dark:bg-[#F59E0B]/15 dark:text-[#FBBF24]',
        destructive:
          'border-[#E3B4AD] bg-[#F7E3E0] text-[#8E2D22] dark:border-[#EF4444]/35 dark:bg-[#EF4444]/15 dark:text-[#F87171]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
