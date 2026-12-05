import Link from 'next/link';
import { Coffee } from 'lucide-react';
import { ThemeSwitcherMenu } from '@/components/theme-toggle';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-6 bg-background relative">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <ThemeSwitcherMenu />
      </div>
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <Link href="/" className="inline-flex items-center gap-2.5 group">
            <div className="h-10 w-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-sm">
              <Coffee className="h-5 w-5" />
            </div>
            <span className="text-xl font-semibold tracking-tight">DisciplineX</span>
          </Link>
          <p className="text-xs text-muted-foreground">
            Personal Daily Productivity &amp; Routine Tracker
          </p>
        </div>
        {children}
      </div>
    </div>
  );
}
