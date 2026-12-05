export interface HelpDetailBlock {
  label: string;
  body: string;
}

export interface HelpSection {
  id: string;
  title: string;
  summary: string;
  keywords: string[];
  whatItIs: string;
  whyUseful: string;
  problemSolved: string;
  whenToUse: string;
  steps: string[];
  whatToEnter: string[];
  afterSaving: string;
  connections: string[];
  example: string;
  extraNotes?: HelpDetailBlock[];
}

export const HELP_SECTIONS: HelpSection[] = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    summary: 'Sign up, set your daily wake/sleep hours, and tour the DisciplineX workspace.',
    keywords: ['signup', 'login', 'onboarding', 'navigation', 'habits', 'report', 'tasks', 'start'],
    whatItIs:
      'DisciplineX is your personal daily scheduler, weekly/monthly routine builder, manual completion tracker, and productivity analytics workspace.',
    whyUseful:
      'It keeps every routine, daily activity, nested step, habit streak, and end-of-day reflection in one calm place.',
    problemSolved:
      'Stops cluttered to-do lists where tiny subtasks crowd out your day and prevents fake progress from automatic task completion.',
    whenToUse:
      'Right after creating your account, or whenever you want to understand how each page fits together.',
    steps: [
      'Create an account on /signup (or sign in on /login) and verify your email if confirmation is enabled.',
      'Complete the quick setup on /onboarding with your Full Name, Wake Time, Sleep Time, and Daily Focus Goal (hours).',
      'Explore the main navigation: Dashboard, Daily Planner, Monthly Routine, Calendar, Analytics, Settings, plus Habits, Daily Report, and Help & Guide.',
      'Add a one-off activity on Dashboard/Daily Planner, or build a Monday–Sunday Weekly Routine on Monthly Routine.',
    ],
    whatToEnter: [
      'Full Name (at least 2 characters)',
      'Daily Wake Time & Sleep Time (HH:MM)',
      'Daily Focus Goal in hours (0.5 to 20 hours)',
    ],
    afterSaving:
      'Your profile and default settings (including 7 starter categories) are saved in Supabase and you enter the Dashboard.',
    connections: [
      'Your wake/sleep window and daily focus target appear in the sidebar summary.',
      'Your timezone and 12h/24h setting control clocks and overdue calculations across Dashboard, Planner, Calendar, Analytics, and Notifications.',
    ],
    example:
      'You sign up, set Wake Time to 06:30, Sleep Time to 23:00, Focus Goal to 6 hours, and land on /dashboard ready to schedule your first Main Activity.',
  },
  {
    id: 'understanding-dashboard',
    title: 'Understanding the Dashboard',
    summary: 'Read Today’s Timetable, live clock, main activity progress bar, and the 5 daily KPI cards.',
    keywords: ['dashboard', 'kpi', 'total', 'completed', 'pending', 'missed', 'percentage', 'progress', 'clock'],
    whatItIs:
      'The Dashboard (/dashboard) is your daily command center showing today’s Main Activities, live clock, progress bar, and upcoming schedule for the next 7 days.',
    whyUseful:
      'Lets you see at a glance what needs attention right now without opening multiple views.',
    problemSolved:
      'Eliminates guesswork about how much of today’s plan is actually done vs overdue.',
    whenToUse:
      'Keep it open throughout the day to start/pause timers, check off sub-activities, and manually mark Main Activities completed.',
    steps: [
      'Check the top header for today’s date (in your configured timezone) and live ticking clock.',
      'Read the Daily Main Activity Progress bar ("Today’s Progress: X / Y main activities completed – Z%").',
      'Expand any card in Today’s Timetable to inspect or check off its sub-activities.',
      'Click Start/Pause to track active time, or click the main checkbox when the Main Activity is finished.',
    ],
    whatToEnter: [
      'No manual entry is required to view metrics—they update automatically from your saved Main Activities.',
      'Click "Add Activity" if you want to quickly add a new Main Activity for today.',
    ],
    afterSaving:
      'Every check, timer update, or newly added Main Activity updates your Dashboard counters and persists to Supabase immediately.',
    connections: [
      'Pulls Main Activities from both single/recurring tasks and generated Monthly Routine instances for today.',
      'Rescheduled tasks are excluded from today’s active totals so your metrics stay accurate.',
    ],
    example:
      'Suppose today has 4 Main Activities (Exercise, Learning, Project Work, Reading). You finished Exercise (4/4 sub-activities + main box checked) and Learning (main box checked). Project Work ended an hour ago and is still unchecked, while Reading starts tonight. Dashboard shows: Scheduled Today = 4, Completed = 2, Missed = 1, Pending = 1, Completion Rate = 50%.',
    extraNotes: [
      {
        label: 'Exact Dashboard Formulas (Main Activities Only)',
        body: 'Scheduled Today = all active non-rescheduled Main Activities for today. Completed = Main Activities you manually checked (status = Completed). Missed = Main Activities logged as Missed OR unchecked after their scheduled end time has passed. Pending = unchecked Main Activities whose end time has not yet passed. Completion Rate = round((Completed ÷ Scheduled Today) × 100). Sub-activities never inflate these numbers.',
      },
    ],
  },
  {
    id: 'creating-first-activity',
    title: 'Creating Your First Activity',
    summary: 'Schedule a Main Activity with time block, duration presets, category, priority, and notes.',
    keywords: ['create', 'add', 'main activity', 'duration', 'overlap', 'recurrence', 'notes', 'planner'],
    whatItIs:
      'A Main Activity is a single scheduled time block (like "Exercise 7:00 AM – 8:30 AM") on Dashboard, Daily Planner, Calendar, or Schedule & Tasks.',
    whyUseful:
      'Groups related steps into one clear block on your timetable instead of cluttering your day with dozens of tiny tasks.',
    problemSolved:
      'Prevents flat, overwhelming task lists and detects overlapping time slots before you double-book yourself.',
    whenToUse:
      'Whenever you want to schedule a one-off activity for a specific date or a simple repeating activity.',
    steps: [
      'Click "Add Activity" on Dashboard, Daily Planner (/planner), or Calendar (/calendar).',
      'Enter Main Activity Name (required) plus optional Description and Notes/Instructions.',
      'Pick the Date, Start Time, and End Time—or click a quick duration preset (30m, 45m, 1h, 90m, 2h). Check "Crosses midnight" if it finishes after 12:00 AM.',
      'Select Category, Priority (Low, Medium, High, Critical), Reminder, and optional Recurrence.',
      'Optionally add nested Sub-Activities at the bottom of the form, then click "Create Activity".',
    ],
    whatToEnter: [
      'Main Activity Name (required, max 140 chars)',
      'Date (YYYY-MM-DD), Start Time, End Time',
      'Category & Priority (defaults: Personal, Medium)',
      'Optional Description, Notes, Reminder, Recurrence, and Sub-Activities',
    ],
    afterSaving:
      'The activity is saved in Supabase (`tasks` + `task_sub_activities`) starting as Pending (never pre-completed) and appears immediately on Dashboard, Planner, and Calendar.',
    connections: [
      'If two active tasks overlap on the same date, an orange warning lists the conflict; you can adjust times or check "I understand and want to keep this overlap".',
      'On /planner, you can also set Top 3 Priorities (MITs) and Daily Notes alongside your schedule.',
    ],
    example:
      'Create "Exercise" for today from 07:00 to 08:30 (90 min) under "Health & Fitness", Priority "High", with 4 sub-activities. Your timetable shows ONE card for Exercise.',
  },
  {
    id: 'adding-sub-activities',
    title: 'Adding Sub-Activities',
    summary: 'Break a Main Activity into reorderable steps with optional durations and notes.',
    keywords: ['sub-activity', 'subactivity', 'steps', 'reorder', 'expand', 'collapse', 'duration', 'notes'],
    whatItIs:
      'Sub-Activities are nested checklist items inside a Main Activity card (for example: Dumbbell workout, Squats, Push-ups, Stretching inside Exercise).',
    whyUseful:
      'Lets you track granular step-by-step details inside an expandable card while keeping your timetable clean.',
    problemSolved:
      'Stops small subtasks from appearing as separate top-level cards or inflating your daily main activity counts.',
    whenToUse:
      'Whenever a Main Activity has multiple sequential exercises, study topics, or checklist steps.',
    steps: [
      'Add sub-activities either inside the Create/Edit Main Activity dialog OR by clicking "Sub-tasks" / "N steps" on any Main Activity card to expand it.',
      'Click "Add Sub-Activity", enter the step name, optional duration in minutes, and optional notes/instructions.',
      'Use the Up/Down arrow buttons to reorder steps, the Edit icon to update a step inline, or the Trash icon to delete it.',
      'Click the card’s Hide/Show button anytime to collapse or expand the steps.',
    ],
    whatToEnter: [
      'Sub-Activity Name (required)',
      'Optional Duration in minutes (positive integer)',
      'Optional Notes / Instructions (e.g., "4 sets of 12 reps")',
    ],
    afterSaving:
      'Sub-activities save to `task_sub_activities` in Supabase with your exact sort order. If the Main Activity came from a routine, structural edits mark only that day as customized.',
    connections: [
      'Each Main Activity card displays a progress bar (`Progress: completed/total (percentage%)`).',
      'When you reschedule a Main Activity on Daily Planner, its sub-activities are copied (unchecked) onto the new date.',
    ],
    example:
      'Inside "Exercise (7:00 AM – 8:30 AM)", you add Dumbbell workout (25m), Squats (20m), Push-ups (15m), and Stretching (15m). Completing 3 of them shows "Progress: 3/4 completed (75%)".',
  },
  {
    id: 'creating-weekly-routines',
    title: 'Creating Weekly Routines',
    summary: 'Build different Main Activities and Sub-Activities for Monday through Sunday.',
    keywords: ['weekly routine', 'weekday', 'monday', 'tuesday', 'copy', 'template'],
    whatItIs:
      'Inside Monthly Routine (/routines), the Weekly Schedule Builder lets you design a 7-day template where Monday through Sunday each have their own Main Activities and Sub-Activities.',
    whyUseful:
      'Real schedules differ by weekday—you might do Exercise on Monday morning and Personal Development on Tuesday morning.',
    problemSolved:
      'Avoids forcing every day into the exact same schedule or manually recreating weekday activities week after week.',
    whenToUse:
      'When setting up your recurring weekly structure before generating a month of daily activities.',
    steps: [
      'Open Monthly Routine (/routines) and click "Create Weekly Routine".',
      'Click any weekday tab (Mon, Tue, Wed, Thu, Fri, Sat, Sun).',
      'Click "Add Main Activity" for that day, set its time, category, priority, notes, and nested sub-activities.',
      'Optionally use "Copy to Other Days" to duplicate a day’s blocks to Mon–Fri or selected days, then customize each day freely.',
    ],
    whatToEnter: [
      'Routine Name and optional Description',
      'For each active weekday: Main Activities (Name, Start/End Time, Category, Priority, optional Notes) and their Sub-Activities',
    ],
    afterSaving:
      'Your weekday definitions are saved in `routine_activities` and `routine_sub_activities`, separate from generated daily tasks.',
    connections: [
      'The weekday template acts as the blueprint when generating or extending monthly schedules.',
      'Keeping templates separate from daily tasks protects your past completion history whenever you adjust future routines.',
    ],
    example:
      'Monday has Exercise (7:00–8:30 AM: Dumbbell workout, Squats, Push-ups) and Learning (10:00–11:00 AM: Python, Practice problems). Tuesday has Personal Development (7:00–8:30 AM: Reading, Note-taking, Revision).',
  },
  {
    id: 'generating-monthly-schedules',
    title: 'Generating Monthly Schedules',
    summary: 'Apply your weekly template to a full month or custom date range with skipped dates and safe future updates.',
    keywords: ['monthly routine', 'generate', 'skip dates', 'duplicate', 'future', 'edit routine', 'history'],
    whatItIs:
      'Monthly Schedule Generation turns your Monday–Sunday weekly template into real daily Main Activities and Sub-Activities across any chosen month or custom date range.',
    whyUseful:
      'Populates 30+ days of structured activities in seconds while respecting holidays/rest days and preventing duplicates.',
    problemSolved:
      'Eliminates tedious day-by-day data entry and prevents template edits from wiping out past completions or customized days.',
    whenToUse:
      'When starting a new month, extending an existing routine into next month, or updating your weekly routine for upcoming days.',
    steps: [
      'In the Routine modal, pick a "Quick Month Preset" (e.g., 2026-12) or set custom Start Date and End Date.',
      'Optionally add "Skip Selected Dates" (such as holidays or travel days) so no routine activities are generated on those dates.',
      'Review the summary count ("Will schedule X main activities and Y sub-activities") and click "Save Routine & Generate Schedule".',
      'To generate another month later using the same weekly template, click "Generate" on the routine card, choose the new range, and confirm.',
      'To change your weekly routine later, click the Edit icon, update weekdays, choose an Apply Scope (Today & future, Tomorrow & future, or Save weekly template only), and save.',
    ],
    whatToEnter: [
      'Start Date & End Date (or Month Preset)',
      'Optional list of Skipped Dates',
    ],
    afterSaving:
      'Daily tasks (`tasks`) and daily sub-activities (`task_sub_activities`) are inserted idempotently for every matching weekday not in Skipped Dates. Re-running generation creates zero duplicates.',
    connections: [
      'Editing ONE generated daily task on Dashboard/Planner/Calendar marks it `Routine (Edited)` and leaves the weekly template unchanged.',
      'Updating your weekly template preserves past history, Completed tasks, tasks with completed sub-activities, and `Routine (Edited)` days without creating duplicates.',
    ],
    example:
      'You generate December 2026 while skipping 2026-12-25. Every Monday gets Exercise, every Tuesday gets Personal Development, and Dec 25 remains clear. On Dec 12 you update Monday Exercise to start at 06:30 AM and apply to future dates: Dec 7 stays untouched, while Dec 14, 21, and 28 update.',
  },
  {
    id: 'using-calendar',
    title: 'Using the Calendar',
    summary: 'Inspect the whole month, spot completed/pending/missed dots, and manage any date’s activities.',
    keywords: ['calendar', 'month', 'date', 'dots', 'select date', 'add activity'],
    whatItIs:
      'The Calendar (/calendar) displays your entire month grid alongside a Selected Date Detail Panel.',
    whyUseful:
      'Lets you verify monthly coverage, compare different weekdays visually, and inspect or edit any past or future date.',
    problemSolved:
      'Gives bird’s-eye visibility across the month without losing the ability to expand sub-activities for a specific day.',
    whenToUse:
      'After generating a monthly routine, when planning upcoming weeks, or when checking a specific date’s progress.',
    steps: [
      'Use the Left/Right arrows or "Today" button to switch months.',
      'Look at each date cell’s `completed/total` count and status dots (Green = completed, Amber = pending, Red = missed).',
      'Click any date cell to load all Main Activities for that date in the right-hand detail panel.',
      'Expand any card to check off sub-activities, check the Main Activity box, edit it, or click "Add Activity" to schedule something new on that date.',
    ],
    whatToEnter: [
      'Click any calendar day to select it; use "Add Activity" to create a Main Activity pre-filled with that date.',
    ],
    afterSaving:
      'Changes update the selected date panel and the monthly summary cards (`Monthly Completion %`, `Total Scheduled`, `Completed`, `Pending`, `Missed`) immediately.',
    connections: [
      'Displays both standalone tasks and routine-generated Main Activities in one unified calendar.',
      'Monthly stats count Main Activities only.',
    ],
    example:
      'You generate a monthly routine and open /calendar: Mondays show "Exercise" and Tuesdays show "Personal Development". Clicking Dec 15 lets you expand Personal Development and check off "Reading".',
  },
  {
    id: 'tracking-completion',
    title: 'Tracking Completion',
    summary: 'Understand independent sub-activity and main activity completion, timers, and rescheduling.',
    keywords: ['completion', 'checkbox', 'undo', 'timer', 'reschedule', 'missed', 'auto-complete'],
    whatItIs:
      'DisciplineX enforces honest, two-level manual completion tracking: Sub-Activities and Main Activities each have their own independent checkboxes.',
    whyUseful:
      'Prevents false positives where finishing subtasks or letting the clock run past end time falsely marks an activity done.',
    problemSolved:
      'Gives you full control over whether a session truly counts as completed, even when some steps were skipped or all steps were checked.',
    whenToUse:
      'Every time you finish a step, finish a Main Activity, undo an accidental check, track focus time, or move an unfinished activity to another day.',
    steps: [
      'Expand a Main Activity card and check/uncheck individual Sub-Activities as you finish each step.',
      'Notice the card progress bar updates (e.g., 4/4 = 100%), while the Main Activity checkbox remains unchecked.',
      'Manually check the Main Activity checkbox when you decide the Main Activity is complete (even if some sub-activities remain unchecked).',
      'Click a checked box again anytime to undo completion—your historical record in `task_completion_records` is preserved.',
      'Use Start/Pause for live time tracking, or click Reschedule (on Planner/Tasks) to move a pending activity to a new date/time while keeping history.',
    ],
    whatToEnter: [
      'One click on a sub-activity or main activity checkbox; optional notes or reschedule date/time.',
    ],
    afterSaving:
      'Both `tasks` (`status`, `completed_at`) and `task_sub_activities` (`is_completed`, `completed_at`) persist immediately in Supabase.',
    connections: [
      'Only manually checked Main Activities count as Completed on Dashboard, Calendar, Analytics, and Daily Report.',
      'Passing scheduled end time displays the status badge as Missed while keeping the checkbox unchecked.',
    ],
    example:
      'You check all 4 sub-activities inside Exercise -> progress reads 4/4 (100%), main status stays Pending. Once you finish cooling down, you check Exercise’s main box -> status becomes Completed.',
  },
  {
    id: 'understanding-analytics',
    title: 'Understanding Analytics',
    summary: 'Interpret Daily/Weekly/Monthly rates, bar & line charts, Category breakdowns, and the Heatmap.',
    keywords: ['analytics', 'charts', 'heatmap', 'consistency', 'weekly', 'monthly', 'category', 'habits', 'report'],
    whatItIs:
      'Analytics (/analytics) turns your saved Main Activities into visual charts, category breakdowns, and a monthly consistency heatmap.',
    whyUseful:
      'Reveals which days and categories you execute well and where time is slipping.',
    problemSolved:
      'Replaces vague feelings about productivity with exact completion percentages and planned-vs-completed hours.',
    whenToUse:
      'At the end of each week or month—or anytime you click a date in the heatmap to review that week.',
    steps: [
      'Open Analytics (/analytics) and optionally pick a Reference Date (defaults to today).',
      'Review the 6 top KPI cards: Daily Rate, Weekly Rate, Monthly Rate, Completed Total, Pending Total, Missed Total.',
      'Inspect the 4 insight cards: Planned vs Completed Hours (Week), Most Productive Day, Top Monthly Days, and Most Missed Category.',
      'Read the 3 Recharts graphs and click any cell in the Monthly Heatmap to jump the Reference Date to that day.',
    ],
    whatToEnter: [
      'Reference Date (YYYY-MM-DD) to choose which day, week (Mon–Sun), and month the charts analyze.',
    ],
    afterSaving:
      'All analytics are calculated live from your real Supabase records.',
    connections: [
      'Only Main Activities are counted in Analytics percentages (rescheduled items are excluded).',
      'Pair with Habits (/habits) for scheduled-day streak tracking and Daily Report (/report) for end-of-day written reflections.',
    ],
    example:
      'If your Weekly Completed vs Missed bar chart shows tall red bars on Wednesday and "Most Missed Category = Work", you know Wednesday work blocks are overloaded and can lighten Wednesday in your Weekly Routine.',
    extraNotes: [
      {
        label: 'How to Read Each Chart',
        body: '1) Weekly Completed vs Missed Activities (Bar Chart): Green = manually completed, Amber = still pending, Red = unchecked past due (Mon–Sun). 2) Planned Time vs Completed Hours (Line Chart): Compares scheduled hours against tracked/completed hours per weekday. 3) Category-Wise Completion (Horizontal Stacked Bar + Table): Shows which categories have the highest completion rate. 4) Monthly Heatmap: Darker squares mean higher daily completion (0 = none, 1 = <35%, 2 = 35–64%, 3 = 65–89%, 4 = ≥90%). Consistency Score = % of active days with ≥70% completion.',
      },
    ],
  },
  {
    id: 'managing-categories',
    title: 'Managing Categories',
    summary: 'Use the 7 built-in categories or create and delete your own custom categories.',
    keywords: ['category', 'categories', 'custom', 'color', 'settings'],
    whatItIs:
      'Categories organize your Main Activities and Weekly Routines (built-in defaults: Personal, Learning, Health & Fitness, Work, Projects, Reading, Other, plus your own custom categories).',
    whyUseful:
      'Lets you filter your Daily Planner and see category-level completion breakdowns in Analytics.',
    problemSolved:
      'Avoids forcing personal routines into rigid categories that do not match your life.',
    whenToUse:
      'When creating an activity that needs a new label (like "Mindfulness" or "Music") or cleaning up custom categories in Settings.',
    steps: [
      'Quick add while creating an activity: click "+ Custom" next to Category in the Add/Edit Main Activity dialog, type a name, and click Add.',
      'Or open Settings (/settings) -> Task Categories, enter a new category name, and click Add.',
      'To delete a custom category, click the Trash icon next to it in Settings (built-in default categories stay protected).',
    ],
    whatToEnter: [
      'Category Name (1 to 40 characters, unique per user).',
    ],
    afterSaving:
      'Saved in `task_categories` with an auto-assigned palette color and immediately selectable in all activity & routine forms.',
    connections: [
      'Powers category filters on Daily Planner and Schedule & Tasks, plus Category-Wise charts on Analytics.',
    ],
    example:
      'You add a custom category "Language Study", assign it to Tuesday’s evening routine, and track its completion rate in Analytics.',
  },
  {
    id: 'changing-appearance',
    title: 'Changing Appearance and Themes',
    summary: 'Switch instantly between Light Mode, Dark Mode, and System Default across all pages.',
    keywords: ['theme', 'dark mode', 'light mode', 'system', 'appearance', 'settings'],
    whatItIs:
      'DisciplineX supports three global appearance modes: Light (Warm Cream), Dark (Slate Navy with Warm Amber accents), and System (follows your OS setting).',
    whyUseful:
      'Keeps the interface comfortable in bright daylight or low-light evening sessions without glare.',
    problemSolved:
      'Applies consistently across every page, modal, dropdown, chart, calendar, and login screen without flickering.',
    whenToUse:
      'Anytime you want to switch themes quickly or lock in your preferred mode.',
    steps: [
      'Quick switch from any page: click the Sun/Moon icon button in the top-right header and choose Light, Dark, or System.',
      'Or open Settings (/settings) -> Appearance and click Light, Dark, or System.',
    ],
    whatToEnter: [
      'Select Light, Dark, or System.',
    ],
    afterSaving:
      'Applies immediately without a page reload, persists in `localStorage` across refreshes and logout/login, and syncs to `user_settings.theme` in Supabase when signed in.',
    connections: [
      'Updates all pages, cards, Recharts graphs, date/time pickers, modals, and toast notifications simultaneously.',
    ],
    example:
      'You switch to Dark Mode from the top bar while reviewing Analytics at night; all charts update immediately, and Dark Mode remains active after refreshing or logging back in.',
  },
  {
    id: 'troubleshooting',
    title: 'Troubleshooting',
    summary: 'Fix common issues with missing migrations, Missed vs Pending status, overlaps, and notifications.',
    keywords: ['troubleshoot', 'error', 'migration', 'missed', 'duplicate', 'notification', 'timezone', 'reset'],
    whatItIs:
      'Solutions for the most common questions and setup errors in DisciplineX.',
    whyUseful:
      'Helps you resolve issues in seconds without losing data.',
    problemSolved:
      'Explains why tasks look Missed, why a migration banner might appear, and how reminders behave.',
    whenToUse:
      'Whenever something behaves unexpectedly or an error banner appears.',
    steps: [
      'Check if a red "Database Migration Required" banner appears on Monthly Routine or Settings.',
      'If so, run any missing SQL migrations in chronological order in your Supabase SQL Editor (000001 through 20261205000002_fix_tasks_rls_recursion.sql) without dropping or resetting existing tables, then refresh.',
      'Check Settings -> Timezone if today’s date or "Missed" status appears shifted by a few hours.',
    ],
    whatToEnter: [
      'No data loss: all migrations are additive and safe.',
    ],
    afterSaving:
      'Refreshing the page clears schema warnings once the SQL migrations are applied.',
    connections: [
      'Settings Timezone affects Dashboard, Planner, Calendar, Analytics, and NotificationCenter.',
    ],
    example:
      'If an afternoon task shows "Missed" while it is still morning for you, open Settings, click "Use browser timezone", and click "Save Preferences".',
    extraNotes: [
      {
        label: 'Common Mistakes & Verified Behavior',
        body: '• "All sub-activities are checked—why isn’t the main task Completed?" -> Intentional: Main activities never auto-complete; check the main box manually when finished. • "Why does an activity say Missed?" -> Unchecked tasks show Pending until their end minute passes, then display Missed in your configured timezone; checking the task manually marks it Completed. • "I edited one day’s task and updated the routine—why didn’t that day change?" -> Edited days are marked `Routine (Edited)` and intentionally protected from template updates. • "Browser notifications didn’t fire when my browser was closed" -> Web Notifications only fire while an app tab is open (closed-browser alerts require a Web Push Service Worker + backend); in-app reminders still appear inside the Bell menu.',
      },
    ],
  },
];

export function filterHelpSections(sections: HelpSection[], query: string): HelpSection[] {
  const q = query.trim().toLowerCase();
  if (!q) return sections;

  return sections.filter((section) => {
    const haystack = [
      section.title,
      section.summary,
      section.whatItIs,
      section.whyUseful,
      section.problemSolved,
      section.whenToUse,
      section.afterSaving,
      section.example,
      ...section.keywords,
      ...section.steps,
      ...section.whatToEnter,
      ...section.connections,
      ...(section.extraNotes?.flatMap((n) => [n.label, n.body]) ?? []),
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });
}
