'use client';

import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Coffee } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { profileSchema } from '@/lib/validations';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Profile } from '@/types/database';
import type { z } from 'zod';

type ProfileFormValues = z.input<typeof profileSchema>;

export function OnboardingForm({
  userId,
  initialProfile,
}: {
  userId: string;
  initialProfile: Profile | null;
}) {
  const router = useRouter();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      full_name: initialProfile?.full_name || '',
      daily_wake_time: initialProfile?.daily_wake_time?.slice(0, 5) || '06:30',
      daily_sleep_time: initialProfile?.daily_sleep_time?.slice(0, 5) || '23:00',
      preferred_daily_study_hours: initialProfile?.preferred_daily_study_hours ?? 6,
    },
  });

  async function onSubmit(rawValues: ProfileFormValues) {
    const values = profileSchema.parse(rawValues);
    const supabase = createClient();
    const { error } = await supabase
      .from('profiles')
      .upsert(
        {
          id: userId,
          full_name: values.full_name,
          daily_wake_time: values.daily_wake_time,
          daily_sleep_time: values.daily_sleep_time,
          preferred_daily_study_hours: values.preferred_daily_study_hours,
          onboarding_completed: true,
        },
        { onConflict: 'id' }
      );

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success('Profile setup complete! Welcome to DisciplineX.');
    router.push('/dashboard');
    router.refresh();
  }

  return (
    <Card className="w-full max-w-xl">
      <CardHeader>
        <div className="flex items-center gap-2.5 mb-1">
          <div className="h-9 w-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center">
            <Coffee className="h-4 w-4" />
          </div>
          <div>
            <CardTitle className="text-xl">Set up your DisciplineX profile</CardTitle>
            <CardDescription>
              Personalize your daily routine window and focus hour target.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="full_name">Full Name *</Label>
            <Input id="full_name" placeholder="Your name" {...register('full_name')} />
            {errors.full_name && (
              <p className="text-xs text-destructive">{errors.full_name.message}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="daily_wake_time">Daily Wake Time</Label>
              <Input id="daily_wake_time" type="time" {...register('daily_wake_time')} />
              {errors.daily_wake_time && (
                <p className="text-xs text-destructive">{errors.daily_wake_time.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="daily_sleep_time">Daily Sleep Time</Label>
              <Input id="daily_sleep_time" type="time" {...register('daily_sleep_time')} />
              {errors.daily_sleep_time && (
                <p className="text-xs text-destructive">{errors.daily_sleep_time.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="preferred_daily_study_hours">Daily Focus Goal (hrs)</Label>
              <Input
                id="preferred_daily_study_hours"
                type="number"
                step="0.5"
                min="0.5"
                max="20"
                {...register('preferred_daily_study_hours')}
              />
              {errors.preferred_daily_study_hours && (
                <p className="text-xs text-destructive">
                  {errors.preferred_daily_study_hours.message}
                </p>
              )}
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Save &amp; Enter Dashboard
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
