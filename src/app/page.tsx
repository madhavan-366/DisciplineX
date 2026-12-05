import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Clock, Coffee, Repeat } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { ThemeSwitcherMenu } from '@/components/theme-toggle';

async function HomeContent() {
  if (!isSupabaseConfigured()) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6 bg-background">
        <div className="max-w-lg w-full rounded-2xl border border-border bg-card p-8 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center">
              <Coffee className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight">DisciplineX Setup Required</h1>
              <p className="text-sm text-muted-foreground">
                Connect your Supabase project to activate authentication and persistent storage.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-secondary/60 p-4 text-sm space-y-2">
            <p className="font-medium">Configuration Steps:</p>
            <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
              <li>
                Create a Supabase project and run the SQL migrations in{' '}
                <code className="font-mono text-foreground">supabase/migrations/</code>.
              </li>
              <li>
                Copy <code className="font-mono text-foreground">.env.example</code> to{' '}
                <code className="font-mono text-foreground">.env.local</code>.
              </li>
              <li>
                Set <code className="font-mono text-foreground">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                <code className="font-mono text-foreground">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
              </li>
              <li>Restart the Next.js server.</li>
            </ol>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              Go to Login <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect('/dashboard');
  }

  return (
    <main className="min-h-screen flex flex-col justify-between bg-background">
      <header className="border-b border-border/80 bg-card/60 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center">
              <Coffee className="h-4 w-4" />
            </div>
            <span className="font-semibold tracking-tight text-lg">DisciplineX</span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <ThemeSwitcherMenu />
            <Link
              href="/login"
              className="whitespace-nowrap text-sm font-medium text-muted-foreground hover:text-foreground transition-colors px-2.5 sm:px-3 py-1.5"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 sm:px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              Get Started <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <section className="max-w-5xl mx-auto px-6 py-16 md:py-24 w-full">
        <div className="max-w-2xl space-y-6">
          <p className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
            Personal Daily Productivity &amp; Routine Tracker
          </p>
          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.15]">
            Design your daily routine. Track every commitment honestly.
          </h1>
          <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
            DisciplineX helps you organize your daily schedule, generate one-month routines, track
            manual task completion, and measure real consistency over time.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              Create your workspace <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-5 py-2.5 text-sm font-medium hover:bg-accent transition-colors"
            >
              Sign in to existing account
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-14">
          <div className="rounded-xl border border-border bg-card p-5 space-y-2">
            <Clock className="h-5 w-5 text-primary" />
            <h2 className="font-semibold text-sm">Daily Task Planner</h2>
            <p className="text-sm text-muted-foreground">
              Schedule personal activities with exact time blocks, categories, and flexible editing.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-5 space-y-2">
            <Repeat className="h-5 w-5 text-primary" />
            <h2 className="font-semibold text-sm">One-Month Routines</h2>
            <p className="text-sm text-muted-foreground">
              Build recurring daily or weekday routines and generate your entire month in one click.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-5 space-y-2">
            <CheckCircle2 className="h-5 w-5 text-primary" />
            <h2 className="font-semibold text-sm">Honest Manual Tracking</h2>
            <p className="text-sm text-muted-foreground">
              Tasks stay unchecked until you complete them, paired with calendar indicators and
              accurate analytics.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-border/80 py-6 text-center text-xs text-muted-foreground">
        DisciplineX — Built for calm, consistent daily execution.
      </footer>
    </main>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <HomeContent />
    </Suspense>
  );
}
