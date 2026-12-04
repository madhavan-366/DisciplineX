# DisciplineX — Personal Daily Productivity & Routine Tracker

DisciplineX is a full-stack personal daily productivity, one-month routine planning, manual completion tracking, and calendar analytics web application built with Next.js App Router, TypeScript, Tailwind CSS v4, and Supabase.

## Core Capabilities

1. **Daily Dashboard (`/dashboard`)**: Today's date, personalized welcome, live clock, visual daily progress bar (`X / Y completed – %`), today's timetable with manual completion checkboxes, upcoming activities, and quick-add task modal.
2. **Daily Planner (`/planner`)**: Schedule personal daily activities with start time, end time or quick duration presets, categories, priorities, manual checkboxes (`Pending` / `Completed` / `Missed`), top 3 priorities, edit/delete confirmations, and rescheduling.
3. **Monthly Routine Planner (`/routines`)**: Create one-month (or custom range) routines with daily, weekday, weekend, or custom day-of-week repetition. Generates idempotent daily tasks automatically, supports editing individual day tasks without altering the routine, and applies routine updates cleanly to future tasks.
4. **Calendar & Monthly Overview (`/calendar`)**: Interactive month-by-month calendar with visual completion indicators (`Completed`, `Pending`, `Missed`), monthly statistics, date selection, manual checkboxes, and direct "Add Task to Date".
5. **Productivity Analytics (`/analytics`)**: Real-data daily, weekly, and monthly completion rates, completed/pending/missed activity totals, most productive days, category-wise completion breakdown, planned vs completed hours chart, and a monthly completion heatmap.
6. **Categories, Habits, Reports & Settings (`/habits`, `/report`, `/settings`)**: Built-in and custom user categories (`Personal`, `Learning`, `Health & Fitness`, `Work`, `Projects`, `Reading`, `Other`), scheduled-day habit streaks, end-of-day reflection journal, 12h/24h format, Espresso Brown & Cream light/dark themes, and CSV export.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run all three Supabase SQL migrations in order in your Supabase SQL Editor:
   - [`supabase/migrations/20261204000001_initial_schema.sql`](supabase/migrations/20261204000001_initial_schema.sql)
   - [`supabase/migrations/20261204000002_security_and_hardening.sql`](supabase/migrations/20261204000002_security_and_hardening.sql)
   - [`supabase/migrations/20261204000003_personal_productivity_and_routines.sql`](supabase/migrations/20261204000003_personal_productivity_and_routines.sql)
3. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_SITE_URL`.
4. Run locally:
   ```bash
   npm run dev
   ```
5. Verify tests, types, lint, and production build:
   ```bash
   npm test
   npm run lint
   npm run build
   ```

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for complete Supabase + GitHub + Vercel deployment instructions.
