'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { resetPasswordSchema } from '@/lib/validations';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { z } from 'zod';

type ResetValues = z.infer<typeof resetPasswordSchema>;

export default function ResetPasswordPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [sessionState, setSessionState] = useState<'checking' | 'ready' | 'missing'>('checking');

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      const t = setTimeout(() => setSessionState('missing'), 0);
      return () => clearTimeout(t);
    }

    const supabase = createClient();
    let active = true;

    async function checkSession() {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setSessionState(data.session ? 'ready' : 'missing');
    }

    void checkSession();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY' || session) {
        setSessionState('ready');
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetPasswordSchema),
  });

  async function onSubmit(values: ResetValues) {
    setServerError(null);
    if (!isSupabaseConfigured()) {
      setServerError('Supabase environment variables are not configured.');
      return;
    }

    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({
      password: values.password,
    });

    if (error) {
      setServerError(error.message);
      toast.error(error.message);
      return;
    }

    toast.success('Password updated successfully');
    router.push('/dashboard');
    router.refresh();
  }

  if (sessionState === 'checking') {
    return (
      <Card>
        <CardContent className="p-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Verifying recovery session...
        </CardContent>
      </Card>
    );
  }

  if (sessionState === 'missing') {
    return (
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 h-11 w-11 rounded-full bg-destructive/10 flex items-center justify-center">
            <AlertTriangle className="h-5 w-5 text-destructive" />
          </div>
          <CardTitle>Recovery session missing or expired</CardTitle>
          <CardDescription>
            Open the password reset link directly from your email, or request a fresh reset link.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center gap-2">
          <Link href="/forgot-password" className={buttonVariants()}>
            Request New Link
          </Link>
          <Link href="/login" className={buttonVariants({ variant: 'outline' })}>
            Back to Login
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Set new password</CardTitle>
        <CardDescription>Choose a strong new password for your DisciplineX account.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {serverError && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {serverError}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="password">New Password</Label>
            <Input
              id="password"
              type="password"
              placeholder="Minimum 8 characters"
              {...register('password')}
            />
            {errors.password && (
              <p className="text-xs text-destructive">{errors.password.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirmPassword">Confirm New Password</Label>
            <Input
              id="confirmPassword"
              type="password"
              placeholder="Re-enter password"
              {...register('confirmPassword')}
            />
            {errors.confirmPassword && (
              <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Update Password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
