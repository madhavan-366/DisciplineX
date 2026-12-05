# DisciplineX — Personal Daily Productivity, Hierarchical Activity & Routine Tracker

DisciplineX is a full-stack personal productivity, weekday-specific weekly/monthly routine planner, hierarchical activity tracker, and analytics web application built with Next.js App Router, TypeScript, Tailwind CSS v4, Recharts, `next-themes`, and Supabase.

> Looking for plain-English, step-by-step instructions and examples? Read the complete **[DisciplineX User Guide](docs/USER_GUIDE.md)** or open **Help & Guide** (`/help`) inside the app.

---

## Core Capabilities

1. **Hierarchical Main Activities & Sub-Activities**:
   - Group related steps inside one **Main Activity** card (name, description, category, date, start/end time, duration presets, priority, notes, manual completion checkbox).
   - Add, edit, delete, reorder, and check off nested **Sub-Activities** (with optional duration and notes) inside expandable Main Activity cards.
   - Two independent completion levels: sub-activities update card progress (`X/Y completed (%)`) without ever auto-completing the Main Activity; passing scheduled end time displays `Missed` rather than auto-completing.
2. **Daily Dashboard (`/dashboard`)**:
   - Greeting and live clock in your configured timezone (`12h` / `24h`), Main Activity progress bar, 5 main-activity KPI cards (`Scheduled Today`, `Completed`, `Pending`, `Missed`, `Completion Rate`), expandable **Today's Timetable** with live timers, **Upcoming Activities**, and quick-add modal.
3. **Daily Planner (`/planner`) & Schedule View (`/tasks`)**:
   - Day navigation (`Previous`, date picker, `Next`, `Today`, `Tomorrow`), keyword/category/status filters, overlap conflict detection, rescheduling with history preservation, **Top 3 Priorities (MITs)**, and **Daily Notes**.
   - `/tasks` adds `Day`, `Week`, and `Month` multi-period tabs.
4. **Weekly & Monthly Routine Builder (`/routines`)**:
   - Configure distinct Main Activities and Sub-Activities for each weekday (**Monday through Sunday**), optionally copy schedules across days, select a **Month Preset** or custom date range, add **Skipped Dates**, and generate daily schedules idempotently with zero duplicates.
   - Edit individual generated days (`Routine (Edited)`) without altering the weekly template, or update the weekly template and apply changes only to future uncompleted activities while preserving history.
5. **Calendar & Monthly Overview (`/calendar`)**:
   - Monthly grid with completion ratios and status dots (Completed / Pending / Missed), monthly summary KPIs, and an interactive Selected Date panel with expandable Main Activity cards.
6. **Productivity Analytics (`/analytics`)**:
   - Daily, weekly, and monthly rates (Main Activities only), weekly Completed vs Missed bar chart, Planned vs Completed hours line chart, category-wise stacked bar chart & table, and a 30/31-day **Monthly Heatmap** with Consistency Score.
7. **Habits (`/habits`), Daily Report (`/report`), Notifications & Settings (`/settings`)**:
   - Scheduled-day habit streaks with a 14-day interactive grid, End-of-Day reflections with 1–5 ratings, in-app & browser reminders, custom categories, CSV export, and **Light / Dark / System** themes (`next-themes`).
8. **In-App Help Center (`/help`), Contextual Help & Interactive Walkthrough**:
   - Searchable 12-section Help Center, non-destructive Interactive Practice Sandbox, contextual `?` help tips, and a replayable 8-step first-time walkthrough.

---

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run all five Supabase SQL migrations **in chronological order** in your Supabase SQL Editor (skip any already-applied migrations without resetting data):
   - [`supabase/migrations/20261204000001_initial_schema.sql`](supabase/migrations/20261204000001_initial_schema.sql)
   - [`supabase/migrations/20261204000002_security_and_hardening.sql`](supabase/migrations/20261204000002_security_and_hardening.sql)
   - [`supabase/migrations/20261204000003_personal_productivity_and_routines.sql`](supabase/migrations/20261204000003_personal_productivity_and_routines.sql)
   - [`supabase/migrations/20261205000001_hierarchical_activities_and_weekly_routines.sql`](supabase/migrations/20261205000001_hierarchical_activities_and_weekly_routines.sql)
   - [`supabase/migrations/20261205000002_fix_tasks_rls_recursion.sql`](supabase/migrations/20261205000002_fix_tasks_rls_recursion.sql)
3. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_SITE_URL`.
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Verify TypeScript, ESLint, tests, and production build:
   ```bash
   npx tsc --noEmit
   npm run lint
   npm test
   npm run build
   ```

See [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) for the complete user manual and [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for Supabase + Vercel deployment instructions.
