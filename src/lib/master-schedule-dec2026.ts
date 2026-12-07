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

export const DECEMBER_2026_ROUTINE_NAME = 'December 2026 – Master Routine (Dec 6–31)';
export const LEGACY_DECEMBER_2026_ROUTINE_NAME = 'December 2026 – Daily Master Schedule';
export const DECEMBER_2026_START_DATE = '2026-12-06';
export const DECEMBER_2026_END_DATE = '2026-12-31';

export const PLACEMENT_STUDY_TOPIC_PRESETS = [
  'DSA and Python practice',
  'SQL and DBMS',
  'Operating Systems and Computer Networks',
  'AI/ML concepts',
  'Project development',
  'Resume improvement',
  'Company-specific preparation',
  'English speaking',
  'Mock interviews',
  'Job applications',
] as const;

export function isInDecember2026RoutineWindow(dateStr: string): boolean {
  return dateStr >= DECEMBER_2026_START_DATE && dateStr <= DECEMBER_2026_END_DATE;
}

export function isMainWorkoutTitle(title: string): boolean {
  const lower = title.toLowerCase();
  if (lower.includes('pre-workout') || lower.includes('post-workout')) return false;
  return lower.includes('workout');
}

type WorkoutTemplate = {
  title: string;
  shortLabel: string;
  description: string;
  notes?: string;
  subActivities: Array<{ title: string; duration_minutes?: number | null; notes?: string | null }>;
};

const WORKOUT_BY_WEEKDAY: Record<number, WorkoutTemplate> = {
  // Monday (1) & Thursday (4) – Chest & Arm Bulk
  1: {
    title: 'Home Workout – Chest & Arm Bulk',
    shortLabel: 'Chest & Arm Bulk',
    description: 'Chest & Arm Bulk (7:10–9:00 AM).',
    subActivities: [
      { title: 'Dumbbell Floor Press (45° Elbow Angle) – 3 sets × 10–12 reps' },
      { title: 'Dumbbell Floor Flyes – 3 sets × 12 reps' },
      { title: 'Standard or Incline Push-Ups – 3 sets × near failure' },
      { title: 'Bent-Over Dumbbell Rows – 3 sets × 12 reps' },
      { title: 'Lying Dumbbell Skull Crushers – 4 sets × 10–12 reps' },
      { title: 'Dumbbell Tricep Kickbacks – 3 sets × 12–15 reps' },
      { title: 'Alternating Dumbbell Bicep Curls – 4 sets × 10–12 reps per arm' },
      { title: 'Dumbbell Hammer Curls – 3 sets × 12 reps' },
    ],
  },
  // Tuesday (2) & Friday (5) – Legs, Shoulders & Core
  2: {
    title: 'Home Workout – Legs, Shoulders & Core',
    shortLabel: 'Legs, Shoulders & Core',
    description: 'Legs, Shoulders & Core (7:10–9:00 AM).',
    subActivities: [
      { title: 'Dumbbell Goblet Squats – 4 sets × 12–15 reps' },
      { title: 'Dumbbell Romanian Deadlifts (RDLs) – 3 sets × 12 reps' },
      { title: 'Dumbbell Reverse Lunges – 3 sets × 10–12 reps per leg' },
      { title: 'Dumbbell Glute Bridges – 3 sets × 15 reps' },
      { title: 'Seated Dumbbell Shoulder Press – 4 sets × 10–12 reps' },
      { title: 'Dumbbell Lateral Raises – 3 sets × 12–15 reps' },
      { title: 'Forearm Planks – 3 sets × 45–60 seconds' },
      { title: 'Lying Leg Raises – 3 sets × 12–15 reps' },
    ],
  },
  // Wednesday (3) & Saturday (6) – Indoor Cardio & Core
  3: {
    title: 'Home Workout – Indoor Cardio & Core',
    shortLabel: 'Indoor Cardio & Core',
    description:
      'Indoor Cardio & Core (7:10–9:00 AM): A. Warm-up (5m), B. Main Conditioning Circuit (32m: 4 rounds × 40s work / 15s switch, 90s rest), C. Deep Core Finisher (10m: 2 rounds, 30s rest), D. Cool-down (3m).',
    notes:
      'A. Warm-up 5m → B. Main Conditioning Circuit 32m (4 rounds: 40s work / 15s switching, 90s rest after each round) → C. Deep Core Finisher 10m (2 rounds with 30s rest) → D. Cool-down 3m.',
    subActivities: [
      { title: 'A. Warm-up: Marching High Knees – 2 minutes', duration_minutes: 2 },
      { title: 'A. Warm-up: Arm Circles – 1 minute', duration_minutes: 1 },
      { title: 'A. Warm-up: Bodyweight Squats – 2 minutes', duration_minutes: 2 },
      {
        title: 'B. Circuit (4 rounds × 40s/15s): Dumbbell Thrusters',
        notes: '40s work / 15s switching; 90s rest after each complete round.',
      },
      {
        title: 'B. Circuit (4 rounds × 40s/15s): Fast Shadow Boxing / Light Dumbbell Punches',
        notes: '40s work / 15s switching; 90s rest after each complete round.',
      },
      {
        title: 'B. Circuit (4 rounds × 40s/15s): Alternating Reverse Lunges',
        notes: '40s work / 15s switching; 90s rest after each complete round.',
      },
      {
        title: 'B. Circuit (4 rounds × 40s/15s): Dumbbell Woodchoppers',
        notes: '40s work / 15s switching; 90s rest after each complete round.',
      },
      {
        title: 'B. Circuit (4 rounds × 40s/15s): Jumping Jacks or Low-Impact Step Jacks',
        notes: '40s work / 15s switching; 90s rest after each complete round.',
      },
      {
        title: 'B. Circuit (4 rounds × 40s/15s): High-Knee March / Jog in Place with Arm Pump',
        notes: '40s work / 15s switching; 90s rest after each complete round.',
      },
      {
        title: 'B. Circuit (4 rounds × 40s/15s): Seated Dumbbell Russian Twists',
        notes: '40s work / 15s switching; 90s rest after each complete round.',
      },
      {
        title: 'B. Circuit (4 rounds × 40s/15s): Mountain Climbers at a steady pace',
        notes: '40s work / 15s switching; 90s rest after each complete round.',
      },
      {
        title: 'C. Core Finisher (2 rounds, 30s rest): Bicycle Crunches – 20 reps',
      },
      {
        title: 'C. Core Finisher (2 rounds, 30s rest): Dead Bugs – 12 reps',
      },
      {
        title: 'C. Core Finisher (2 rounds, 30s rest): Side Plank – 30 seconds per side',
      },
      { title: "D. Cool-down: Child's pose", duration_minutes: 1 },
      { title: 'D. Cool-down: Cat-cow', duration_minutes: 1 },
      { title: 'D. Cool-down: Hamstring and chest stretches', duration_minutes: 1 },
    ],
  },
  // Sunday (0) – Full Recovery & Weekly Preparation
  0: {
    title: 'Home Workout – Full Recovery & Weekly Preparation',
    shortLabel: 'Full Recovery & Prep',
    description:
      'No structured workout. Light stretching only, Amla + Bhringraj scalp mask (20 min), batch-boil eggs, and marinate chicken for Monday–Wednesday.',
    subActivities: [
      { title: 'No structured workout' },
      { title: 'Light stretching only' },
      { title: 'Amla + Bhringraj scalp mask – 20 minutes', duration_minutes: 20 },
      { title: 'Batch-boil eggs' },
      { title: 'Marinate chicken for Monday–Wednesday' },
    ],
  },
};

WORKOUT_BY_WEEKDAY[4] = WORKOUT_BY_WEEKDAY[1];
WORKOUT_BY_WEEKDAY[5] = WORKOUT_BY_WEEKDAY[2];
WORKOUT_BY_WEEKDAY[6] = WORKOUT_BY_WEEKDAY[3];

export interface FaceScalpCareTemplate {
  title: string;
  shortBadge: string;
  treatment: string;
  durationLabel: string;
  description: string;
  notes?: string;
  subActivities: Array<{ title: string; duration_minutes?: number | null; notes?: string | null }>;
}

export function getFaceScalpCareForWeekday(dow: number): FaceScalpCareTemplate {
  // Monday (1) & Thursday (4)
  if (dow === 1 || dow === 4) {
    return {
      title: 'Daily Face / Scalp Care – Besan + Curd + Turmeric + Honey Face Mask',
      shortBadge: 'Face Mask',
      treatment: 'Besan + Curd + Turmeric + Honey face mask',
      durationLabel: '10–12 minutes',
      description: 'Besan + Curd + Turmeric + Honey face mask · Duration: 10–12 minutes.',
      subActivities: [
        {
          title: 'Besan + Curd + Turmeric + Honey face mask',
          duration_minutes: 12,
          notes: '10–12 minutes',
        },
      ],
    };
  }

  // Tuesday (2) & Friday (5)
  if (dow === 2 || dow === 5) {
    return {
      title: 'Daily Face / Scalp Care – Rice Flour + Pure Aloe Vera Gel',
      shortBadge: 'Aloe Gel',
      treatment: 'Rice flour + Pure Aloe Vera Gel',
      durationLabel: 'Leave-on as appropriate',
      description: 'Rice flour + Pure Aloe Vera Gel · Duration: Leave-on as appropriate.',
      subActivities: [
        {
          title: 'Rice flour + Pure Aloe Vera Gel',
          duration_minutes: null,
          notes: 'Leave-on as appropriate',
        },
      ],
    };
  }

  // Wednesday (3) & Saturday (6)
  if (dow === 3 || dow === 6) {
    return {
      title: 'Daily Face / Scalp Care – Curry Leaf + Coconut Oil Scalp Massage',
      shortBadge: 'Scalp Oil',
      treatment: 'Curry Leaf + Coconut Oil scalp massage',
      durationLabel: '30–45 minutes',
      description: 'Curry Leaf + Coconut Oil scalp massage · Duration: 30–45 minutes.',
      notes:
        "Include mild shampoo in the following day's shower only if needed based on the treatment and hair-washing plan.",
      subActivities: [
        {
          title: 'Curry Leaf + Coconut Oil scalp massage',
          duration_minutes: 45,
          notes:
            "30–45 minutes. Include mild shampoo in tomorrow's shower only if needed based on hair-washing plan.",
        },
      ],
    };
  }

  // Sunday (0)
  return {
    title: 'Daily Face / Scalp Care – Cleanser + Moisturizer + Sunscreen',
    shortBadge: 'Basic + Scalp',
    treatment: 'Cleanser + Moisturizer + Sunscreen only',
    durationLabel: 'Daily basic care',
    description:
      'Cleanser + Moisturizer + Sunscreen only (Daily basic care). Additional Sunday Amla + Bhringraj scalp mask (20 min) is included in Sunday Recovery & Weekly Preparation.',
    notes: 'Additional Sunday treatment: Amla + Bhringraj scalp mask – 20 minutes (in morning recovery block).',
    subActivities: [
      {
        title: 'Cleanser + Moisturizer + Sunscreen only',
        duration_minutes: null,
        notes: 'Daily basic care',
      },
    ],
  };
}

export function getWorkoutForWeekday(dow: number): WorkoutTemplate {
  return WORKOUT_BY_WEEKDAY[dow] ?? WORKOUT_BY_WEEKDAY[0];
}

export function buildDecember2026DayActivities(dow: number): RoutineActivityDraft[] {
  const workout = getWorkoutForWeekday(dow);
  const faceScalpCare = getFaceScalpCareForWeekday(dow);
  // Thursday (4) follows Wednesday (3), Sunday (0) follows Saturday (6)
  const followsScalpOilDay = dow === 4 || dow === 0;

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
      title: 'Wake Up & Morning Skin Care',
      description:
        'Drink 500 ml plain water. Wash face and beard with gentle cleanser, never body soap.',
      category: 'Personal',
      priority: 'High',
      start_time: '06:30',
      end_time: '06:45',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Pre-Workout Fuel & Hair Pigment Support',
      description: '1 banana + 4–5 soaked almonds.',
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
      end_time: '09:00',
      crosses_midnight: false,
      sub_activities: workout.subActivities.map((s) => ({ ...s })),
    }),
    make({
      title: 'Post-Workout Freshness',
      description: followsScalpOilDay
        ? 'Freshen up and have amla juice. Include mild shampoo in shower only if needed based on yesterday’s Curry Leaf + Coconut Oil scalp massage and hair-washing plan.'
        : 'Freshen up and have amla juice.',
      notes: followsScalpOilDay
        ? 'Following Wed/Sat scalp oil massage: use mild shampoo only if needed.'
        : null,
      category: 'Personal',
      priority: 'Medium',
      start_time: '09:00',
      end_time: '09:15',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'High-Protein Breakfast',
      description:
        '3 whole eggs + 2 egg whites, boiled or bhurji, with 2 slices whole-wheat toast or 2 idlis/dosas.',
      category: 'Health & Fitness',
      priority: 'High',
      start_time: '09:20',
      end_time: '10:00',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Household Work',
      description: 'Cloth washing and other household activities.',
      category: 'Personal',
      priority: 'Medium',
      start_time: '10:00',
      end_time: '11:00',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Placement Preparation – Block 1',
      description: 'Technical preparation with 5–10 minute breaks every 30 minutes.',
      notes: 'Add, edit, or remove date-specific study subtasks inside this card for this date.',
      category: 'Learning',
      priority: 'Critical',
      start_time: '11:00',
      end_time: '13:45',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'High-Protein Lunch',
      description:
        '150g chicken breast or fish, 1 cup steamed rice, keerai/vegetable poriyal and plain curd.',
      category: 'Health & Fitness',
      priority: 'Medium',
      start_time: '13:45',
      end_time: '14:30',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Placement Preparation – Block 2',
      description: 'Placement preparation, studying, projects and technical practice.',
      notes: 'Add, edit, or remove date-specific study/project subtasks for this date.',
      category: 'Projects',
      priority: 'High',
      start_time: '14:30',
      end_time: '16:30',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: faceScalpCare.title,
      description: faceScalpCare.description,
      notes: faceScalpCare.notes ?? null,
      category: 'Personal',
      priority: 'Medium',
      start_time: '16:30',
      end_time: '17:00',
      crosses_midnight: false,
      sub_activities: faceScalpCare.subActivities.map((s) => ({ ...s })),
    }),
    make({
      title: 'Evening Refresh',
      description: followsScalpOilDay
        ? 'Bath, evening snacks and tea. Include mild shampoo if needed based on yesterday’s scalp oil treatment and hair-washing plan.'
        : 'Bath, evening snacks and tea.',
      category: 'Personal',
      priority: 'Medium',
      start_time: '17:00',
      end_time: '18:00',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Rest & Mobile Time',
      description: 'Relax and use mobile.',
      category: 'Personal',
      priority: 'Low',
      start_time: '18:00',
      end_time: '18:45',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Communication Practice',
      description: 'Daily English-speaking and communication improvement practice.',
      notes: 'Add date-specific English-speaking or mock communication subtasks inside this card.',
      category: 'Learning',
      priority: 'High',
      start_time: '18:50',
      end_time: '19:20',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Job Applications & Study',
      description: 'Job searching, applications and study-related work.',
      notes: 'Add date-specific job application or study subtasks inside this card.',
      category: 'Work',
      priority: 'High',
      start_time: '19:25',
      end_time: '21:00',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Healthy Dinner',
      description: 'Healthy and balanced dinner.',
      category: 'Health & Fitness',
      priority: 'Medium',
      start_time: '21:00',
      end_time: '21:30',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Personal / Free Time',
      description: 'Any pending work, free time or study-related activities.',
      category: 'Personal',
      priority: 'Low',
      start_time: '21:30',
      end_time: '22:00',
      crosses_midnight: false,
      sub_activities: [],
    }),
    make({
      title: 'Sleep',
      description: 'Target 8 hours of sleep. Screens off by 10:00 PM.',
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
  for (const dow of [0, 1, 2, 3, 4, 5, 6]) {
    activities.push(...buildDecember2026DayActivities(dow));
  }
  return {
    name: DECEMBER_2026_ROUTINE_NAME,
    description:
      'Updated December 6–31, 2026 master routine: 17 daily time blocks, weekday-specific home workouts, weekly face/scalp care treatments, and date-customizable placement & communication blocks.',
    start_date: DECEMBER_2026_START_DATE,
    end_date: DECEMBER_2026_END_DATE,
    skipped_dates: [],
    activities,
  };
}

/**
 * Safely retires uncompleted Dec 6–31 tasks from the legacy Dec 1–31 routine template
 * while keeping Dec 1–5 untouched, preserving all Completed tasks, completion records,
 * tasks with completed sub-activities, Routine (Edited) exceptions, and unrelated routines.
 */
async function retireLegacyDec6To31UncompletedTasks(
  supabase: SupabaseClient,
  userId: string
): Promise<{ error: string | null }> {
  const { data: legacyRows, error: findErr } = await supabase
    .from('routines')
    .select('id, is_active')
    .eq('user_id', userId)
    .eq('name', LEGACY_DECEMBER_2026_ROUTINE_NAME)
    .order('created_at', { ascending: true })
    .limit(1);

  if (findErr || !legacyRows || legacyRows.length === 0) {
    return { error: findErr ? findErr.message : null };
  }

  const legacyRoutine = legacyRows[0] as { id: string; is_active: boolean };

  const { data: dec6To31Tasks, error: fetchErr } = await supabase
    .from('tasks')
    .select('id, status, is_routine_exception')
    .eq('user_id', userId)
    .eq('routine_id', legacyRoutine.id)
    .gte('task_date', DECEMBER_2026_START_DATE)
    .lte('task_date', DECEMBER_2026_END_DATE);

  if (fetchErr) {
    return { error: fetchErr.message };
  }

  const candidates = (
    (dec6To31Tasks ?? []) as Array<{
      id: string;
      status: string;
      is_routine_exception: boolean;
    }>
  )
    .filter((t) => t.status !== 'Completed' && !t.is_routine_exception)
    .map((t) => t.id);

  if (candidates.length > 0) {
    const protectedIds = new Set<string>();
    for (let i = 0; i < candidates.length; i += 80) {
      const chunk = candidates.slice(i, i + 80);
      const { data: compSubs, error: subErr } = await supabase
        .from('task_sub_activities')
        .select('task_id')
        .eq('user_id', userId)
        .in('task_id', chunk)
        .eq('is_completed', true);
      if (subErr) return { error: subErr.message };
      for (const row of (compSubs ?? []) as Array<{ task_id: string }>) {
        if (row.task_id) protectedIds.add(row.task_id);
      }
    }

    const deletableIds = candidates.filter((id) => !protectedIds.has(id));
    for (let i = 0; i < deletableIds.length; i += 80) {
      const chunk = deletableIds.slice(i, i + 80);
      const { error: delErr } = await supabase
        .from('tasks')
        .delete()
        .eq('user_id', userId)
        .eq('routine_id', legacyRoutine.id)
        .in('id', chunk);
      if (delErr) return { error: delErr.message };
    }
  }

  if (legacyRoutine.is_active) {
    await supabase
      .from('routines')
      .update({ is_active: false })
      .eq('id', legacyRoutine.id)
      .eq('user_id', userId);
  }

  return { error: null };
}

/**
 * Idempotently creates or tops up the December 6–31, 2026 Master Routine
 * strictly within [2026-12-06, 2026-12-31].
 * Never touches Dec 1–5, never generates into January 2027, and never duplicates records.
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
  const { data: existingRows, error: findErr } = await supabase
    .from('routines')
    .select('*')
    .eq('user_id', userId)
    .eq('name', DECEMBER_2026_ROUTINE_NAME)
    .order('created_at', { ascending: true })
    .limit(1);

  if (findErr) {
    return {
      routine: null,
      created: false,
      generatedCount: 0,
      subActivityCount: 0,
      error: findErr.message,
    };
  }

  const existingRoutine = (existingRows?.[0] as Routine | undefined) ?? null;

  if (!existingRoutine) {
    const retireRes = await retireLegacyDec6To31UncompletedTasks(supabase, userId);
    if (retireRes.error) {
      return {
        routine: null,
        created: false,
        generatedCount: 0,
        subActivityCount: 0,
        error: retireRes.error,
      };
    }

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

  const routine = existingRoutine;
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

  // Check if all candidate tasks already exist before triggering range generation
  const existingKeys = new Set<string>();
  for (let i = 0; i < actIds.length; i += 80) {
    const chunk = actIds.slice(i, i + 80);
    const { data: existingTasks, error: exErr } = await supabase
      .from('tasks')
      .select('routine_activity_id, task_date')
      .eq('user_id', userId)
      .in('routine_activity_id', chunk)
      .gte('task_date', DECEMBER_2026_START_DATE)
      .lte('task_date', DECEMBER_2026_END_DATE);
    if (exErr) {
      return {
        routine,
        created: false,
        generatedCount: 0,
        subActivityCount: 0,
        error: exErr.message,
      };
    }
    for (const row of (existingTasks ?? []) as Array<{
      routine_activity_id: string | null;
      task_date: string;
    }>) {
      if (row.routine_activity_id) {
        existingKeys.add(`${row.routine_activity_id}|${row.task_date}`);
      }
    }
  }

  const missingCount = candidateRows.filter(
    (r) => !existingKeys.has(`${r.routine_activity_id}|${r.task_date}`)
  ).length;

  if (missingCount === 0) {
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
