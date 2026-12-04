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
          'border-[#B8CEB8] bg-[#E8F1E8] text-[#325232] dark:border-[#3A523A] dark:bg-[#213021] dark:text-[#A4C6A4]',
        warning:
          'border-[#E5CCA8] bg-[#F8EFE0] text-[#8B5319] dark:border-[#553D22] dark:bg-[#332415] dark:text-[#DFAC72]',
        destructive:
          'border-[#E3B4AD] bg-[#F7E3E0] text-[#8E2D22] dark:border-[#5E2A24] dark:bg-[#381C18] dark:text-[#EC9A8F]',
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
