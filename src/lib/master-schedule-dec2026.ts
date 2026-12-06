import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildRoutineGeneratedTaskRows,
  createRoutineAndGenerateTasks,
  generateRoutineTasksForRange,
  type RoutineActivityDraft,
  type RoutineInput,
} from '@/lib/supabase/routines';
import type {
  Routine,
  RoutineActivity,
  RoutineSubActivity,
} from '@/types/database';

export const DECEMBER_2026_ROUTINE_NAME = 'December 2026 – Daily Master Schedule';
export const DECEMBER_2026_START_DATE = '2026-12-01';
export const DECEMBER_2026_END_DATE = '2026-12-31';

export const PLACEMENT_STUDY_TOPIC_PRESETS = [
  'DSA problem solving',
  'Python practice',
  'SQL queries',
  'DBMS',
  'Operating Systems',
  'Computer Networks',
  'AI/ML concepts',
  'Project development',
  'Resume preparation',
  'Company-specific preparation',
  'Mock interviews',
  'Aptitude and reasoning',
] as const;

type WorkoutTemplate = {
  title: string;
  description: string;
  notes?: string;
  subActivities: Array<{ title: string; duration_minutes?: number | null; notes?: string | null }>;
};

const WORKOUT_BY_WEEKDAY: Record<number, WorkoutTemplate> = {
  // Monday (1) & Thursday (4) – Upper Body & Arm Bulk
  1: {
    title: 'Main Workout – Upper Body & Arm Bulk',
    description: 'Upper Body & Arm Bulk (7:10–8:00 AM)',
    subActivities: [
      { title: 'Close-Grip Dumbbell Floor Press – 3 × 10–12' },
      { title: 'Bent-Over Dumbbell Rows – 3 × 12' },
      { title: 'Lying Dumbbell Skull Crushers – 4 × 10–12' },
      { title: 'Alternating Dumbbell Bicep Curls – 4 × 10–12 per arm' },
      { title: 'Dumbbell Hammer Curls – 3 × 12' },
      { title: 'Seated Concentration Curls – 3 × 10–12 per arm' },
    ],
  },
  // Tuesday (2) & Friday (5) – Legs, Shoulders & Core
  2: {
    title: 'Main Workout – Legs, Shoulders & Core',
    description: 'Legs, Shoulders & Core (7:10–8:00 AM)',
    subActivities: [
      { title: 'Dumbbell Goblet Squats – 4 × 12–15' },
      { title: 'Dumbbell Reverse Lunges – 3 × 10–12 per leg' },
      { title: 'Seated Dumbbell Shoulder Press – 4 × 10–12' },
      { title: 'Dumbbell Glute Bridges – 3 × 15' },
      { title: 'Forearm Planks – 3 × 45–60 seconds' },
      { title: 'Lying Leg Raises – 3 × 12–15' },
    ],
  },
  // Wednesday (3) & Saturday (6) – Cardio & Conditioning
  3: {
    title: 'Main Workout – Cardio & Conditioning',
    description: 'Cardio & Conditioning (7:10–8:00 AM)',
    subActivities: [
      { title: 'Brisk Walking – 40–45 minutes', duration_minutes: 45 },
      { title: 'Mountain Climbers – 30 seconds' },
      { title: 'Bicycle Crunches – 30 seconds' },
      { title: 'Rest – 30 seconds' },
      { title: 'Repeat the circuit for 3 rounds' },
      { title: 'Shoulder and hamstring stretching' },
    ],
  },
  // Sunday (0) – Full Rest & Meal Prep
  0: {
    title: 'Main Workout – Full Rest & Meal Prep',
    description:
      'No structured workout. Meal preparation for the upcoming week; prepare boiled eggs or marinated chicken; maintain the daily routine and sleep schedule.',
    subActivities: [
      { title: 'Meal preparation for the upcoming week' },
      { title: 'Prepare boiled eggs or marinated chicken' },
      { title: 'Maintain the daily routine and sleep schedule' },
    ],
  },
};

// Map Thu -> Mon, Fri -> Tue, Sat -> Wed
WORKOUT_BY_WEEKDAY[4] = WORKOUT_BY_WEEKDAY[1];
WORKOUT_BY_WEEKDAY[5] = WORKOUT_BY_WEEKDAY[2];
WORKOUT_BY_WEEKDAY[6] = WORKOUT_BY_WEEKDAY[3];

function getEveningCareForWeekday(dow: number): {
  description: string;
  notes?: string;
  subActivities: Array<{ title: string; notes?: string | null }>;
} {
  if (dow === 1 || dow === 4) {
    return {
      description:
        'Roasted chana/pumpkin seeds, buttermilk or guava · Weekly treatment: Besan + curd + turmeric face mask',
      subActivities: [
        { title: 'Roasted chana/pumpkin seeds, buttermilk or guava' },
        { title: 'Besan + curd + turmeric face mask' },
      ],
    };
  }
  if (dow === 3 || dow === 6) {
    return {
      description:
        'Roasted chana/pumpkin seeds, buttermilk or guava · Weekly treatment: Curry leaf + coconut oil scalp massage',
      notes: 'Include mild shampoo during the following morning shower (8:00–8:20 AM).',
      subActivities: [
        { title: 'Roasted chana/pumpkin seeds, buttermilk or guava' },
        {
          title: 'Curry leaf + coconut oil scalp massage',
          notes: 'Wash with mild shampoo during tomorrow morning shower (8:00–8:20 AM).',
        },
      ],
    };
  }
  return {
    description: 'Roasted chana/pumpkin seeds, buttermilk or guava',
    subActivities: [{ title: 'Roasted chana/pumpkin seeds, buttermilk or guava' }],
  };
}

function getShowerForWeekday(dow: number): {
  description: string;
  subActivities: Array<{ title: string; notes?: string | null }>;
} {
  // Following morning after Wednesday (3 -> Thu 4) and Saturday (6 -> Sun 0) scalp oil massage
  const isOilWashMorning = dow === 4 || dow === 0;
  if (isOilWashMorning) {
    return {
      description:
        'Shower, mild shampoo (oil-wash day following scalp massage), 2–3 drops sweet almond oil for beard',
      subActivities: [
        { title: 'Shower' },
        { title: 'Mild shampoo wash (oil-wash day following scalp massage)' },
        { title: '2–3 drops sweet almond oil for beard' },
      ],
    };
  }

  return {
    description: 'Shower, shampoo on oil-wash days, 2–3 drops sweet almond oil for beard',
    subActivities: [
      { title: 'Shower' },
      { title: '2–3 drops sweet almond oil for beard' },
    ],
  };
}

export function buildDecember2026DayActivities(dow: number): RoutineActivityDraft[] {
  const workout = WORKOUT_BY_WEEKDAY[dow];
  const shower = getShowerForWeekday(dow);
  const eveningCare = getEveningCareForWeekday(dow);

  const make = (
    item: Omit<RoutineActivityDraft, 'weekday' | 'repeat_pattern' | 'repeat_days'>
  ): RoutineActivityDraft => ({
    ...item,
    weekday: dow,
    repeat_pattern: 'custom',
    repeat_days: [dow],
  });

  return [
    make({
      title: 'Wake Up & Morning Skin/Beard Prep',
      description:
        'Drink 500 ml water, gentle face and beard cleanser, moisturizer, SPF 30+ sunscreen',
      category: 'Personal',
      priority: 'High',
      start_time: '06:30',
      end_time: '06:45',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Pre-Workout Fuel & Hair Nutrition',
      description: '1 banana, 4–5 soaked almonds, 1 tsp roasted flaxseeds, 1 amla',
      category: 'Health & Fitness',
      priority: 'High',
      start_time: '06:45',
      end_time: '07:05',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: workout.title,
      description: workout.description,
      notes: workout.notes ?? null,
      category: 'Health & Fitness',
      priority: 'High',
      start_time: '07:10',
      end_time: '08:00',
      crosses_midnight: false,
      sub_activities: workout.subActivities.map((s) => ({ ...s })),
    }),
    make({
      title: 'Shower & Beard Hydration',
      description: shower.description,
      category: 'Personal',
      priority: 'Medium',
      start_time: '08:00',
      end_time: '08:20',
      crosses_midnight: false,
      sub_activities: shower.subActivities.map((s) => ({ ...s })),
    }),
    make({
      title: 'High-Protein Breakfast',
      description:
        '3 whole eggs + 2 egg whites, whole-wheat toast or 2 idlis/dosas, green tea or black coffee',
      category: 'Health & Fitness',
      priority: 'High',
      start_time: '08:20',
      end_time: '08:45',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Placement Prep Block 1',
      description: 'DSA, aptitude, reasoning, AI/ML and Data Science concepts',
      notes: 'Add date-specific study subtasks inside this card for today.',
      category: 'Learning',
      priority: 'Critical',
      start_time: '09:00',
      end_time: '13:00',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'High-Protein Lunch',
      description: '150g chicken or fish, rice, vegetables/keerai, curd',
      category: 'Health & Fitness',
      priority: 'Medium',
      start_time: '13:00',
      end_time: '13:45',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Power Rest / Eye Recovery',
      description: '20-minute nap or eyes-closed rest',
      category: 'Personal',
      priority: 'Medium',
      start_time: '13:45',
      end_time: '14:15',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Placement Prep Block 2',
      description:
        'Projects, SQL, resume tailoring, company assessments and interview preparation',
      notes: 'Add date-specific project/SQL/interview subtasks inside this card for today.',
      category: 'Projects',
      priority: 'High',
      start_time: '14:15',
      end_time: '17:15',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Evening Snack & Weekly Hair/Face Care',
      description: eveningCare.description,
      notes: eveningCare.notes ?? null,
      category: 'Personal',
      priority: 'Medium',
      start_time: '17:15',
      end_time: '17:45',
      crosses_midnight: false,
      sub_activities: eveningCare.subActivities.map((s) => ({ ...s })),
    }),
    make({
      title: 'Placement Prep Block 3',
      description:
        'Revision, aptitude drills, company applications, mock HR and behavioral Q&A',
      notes: 'Add date-specific revision/mock subtasks inside this card for today.',
      category: 'Learning',
      priority: 'High',
      start_time: '17:45',
      end_time: '20:00',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Light High-Protein Dinner',
      description:
        'Chicken, fish or egg bhurji with 2 chapatis or light vegetable soup/salad',
      category: 'Health & Fitness',
      priority: 'Medium',
      start_time: '20:00',
      end_time: '20:30',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Night Skin & Under-Eye Routine',
      description: 'Gentle cleanser, aloe vera gel, under-eye care',
      category: 'Personal',
      priority: 'Medium',
      start_time: '21:30',
      end_time: '22:00',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Sleep',
      description: 'Screens off by 10 PM; target 8 hours of sleep',
      category: 'Personal',
      priority: 'Critical',
      start_time: '22:30',
      end_time: '06:30',
      crosses_midnight: true,
      sub_activities: [],
    }),
  ];
}

export function buildDecember2026RoutineInput(): RoutineInput {
  const activities: RoutineActivityDraft[] = [];
  for (const dow of [1, 2, 3, 4, 5, 6, 0]) {
    activities.push(...buildDecember2026DayActivities(dow));
  }
  return {
    name: DECEMBER_2026_ROUTINE_NAME,
    description:
      'Complete tentative daily schedule, weekday workout automation, weekly skin/hair care, and customizable placement preparation blocks for December 1–31, 2026.',
    start_date: DECEMBER_2026_START_DATE,
    end_date: DECEMBER_2026_END_DATE,
    skipped_dates: [],
    activities,
  };
}

/**
 * Idempotently creates or tops up the December 2026 – Daily Master Schedule routine
 * and generates all missing Dec 1–31, 2026 tasks without duplicating existing records.
 */
export async function ensureDecember2026MasterRoutine(
  supabase: SupabaseClient,
  userId: string
): Promise<{
  routine: Routine | null;
  created: boolean;
  generatedCount: number;
  subActivityCount: number;
  error: string | null;
}> {
  const { data: existingRoutine, error: findErr } = await supabase
    .from('routines')
    .select('*')
    .eq('user_id', userId)
    .eq('name', DECEMBER_2026_ROUTINE_NAME)
    .maybeSingle();

  if (findErr) {
    return {
      routine: null,
      created: false,
      generatedCount: 0,
      subActivityCount: 0,
      error: findErr.message,
    };
  }

  if (!existingRoutine) {
    const input = buildDecember2026RoutineInput();
    const res = await createRoutineAndGenerateTasks(supabase, userId, input);
    return {
      routine: res.routine,
      created: Boolean(res.routine),
      generatedCount: res.generatedCount,
      subActivityCount: res.subActivityCount,
      error: res.error,
    };
  }

  const routine = existingRoutine as Routine;
  const { data: actsData, error: actsErr } = await supabase
    .from('routine_activities')
    .select('*')
    .eq('user_id', userId)
    .eq('routine_id', routine.id)
    .order('sort_order', { ascending: true });

  if (actsErr) {
    return {
      routine,
      created: false,
      generatedCount: 0,
      subActivityCount: 0,
      error: actsErr.message,
    };
  }

  const acts = (actsData ?? []) as RoutineActivity[];
  const actIds = acts.map((a) => a.id);
  const subs: RoutineSubActivity[] = [];
  for (let i = 0; i < actIds.length; i += 80) {
    const chunk = actIds.slice(i, i + 80);
    const { data: subsData, error: subsErr } = await supabase
      .from('routine_sub_activities')
      .select('*')
      .eq('user_id', userId)
      .in('routine_activity_id', chunk)
      .order('sort_order', { ascending: true });
    if (subsErr) {
      return {
        routine,
        created: false,
        generatedCount: 0,
        subActivityCount: 0,
        error: subsErr.message,
      };
    }
    if (subsData) subs.push(...(subsData as RoutineSubActivity[]));
  }

  // Only fill missing routine tasks that were not previously generated
  const candidateRows = buildRoutineGeneratedTaskRows({
    userId,
    routineId: routine.id,
    activities: acts,
    startDate: DECEMBER_2026_START_DATE,
    endDate: DECEMBER_2026_END_DATE,
    skippedDates: routine.skipped_dates ?? [],
  });

  if (candidateRows.length === 0) {
    return { routine, created: false, generatedCount: 0, subActivityCount: 0, error: null };
  }

  const genRes = await generateRoutineTasksForRange(
    supabase,
    userId,
    routine,
    acts,
    subs,
    {
      startDate: DECEMBER_2026_START_DATE,
      endDate: DECEMBER_2026_END_DATE,
      skippedDates: routine.skipped_dates ?? [],
    }
  );

  return {
    routine,
    created: false,
    generatedCount: genRes.generatedCount,
    subActivityCount: genRes.subActivityCount,
    error: genRes.error,
  };
}
