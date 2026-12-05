# DisciplineX — Complete User Guide

Welcome to **DisciplineX**, your personal daily planner, weekly and monthly routine builder, manual completion tracker, and productivity analytics workspace.

This guide explains every feature in plain English so you can use DisciplineX confidently from day one.

---

## Table of Contents

1. [How Everything Fits Together (The Activity Hierarchy)](#1-how-everything-fits-together-the-activity-hierarchy)
2. [Getting Started & Account Setup](#2-getting-started--account-setup)
3. [Dashboard (`/dashboard`) & How Metrics Are Calculated](#3-dashboard-dashboard--how-metrics-are-calculated)
4. [Main Activities & Sub-Activities](#4-main-activities--sub-activities)
5. [Daily Planner (`/planner`) & Schedule View (`/tasks`)](#5-daily-planner-planner--schedule-view-tasks)
6. [Weekly & Monthly Routine Builder (`/routines`)](#6-weekly--monthly-routine-builder-routines)
7. [Calendar & Monthly Overview (`/calendar`)](#7-calendar--monthly-overview-calendar)
8. [Completion Tracking Rules (Manual Control)](#8-completion-tracking-rules-manual-control)
9. [Productivity Analytics (`/analytics`)](#9-productivity-analytics-analytics)
10. [Habits (`/habits`), Daily Report (`/report`) & Notifications](#10-habits-habits-daily-report-report--notifications)
11. [Categories, Settings & Themes (`/settings`)](#11-categories-settings--themes-settings)
12. [Common Mistakes & Troubleshooting](#12-common-mistakes--troubleshooting)

---

## 1. How Everything Fits Together (The Activity Hierarchy)

DisciplineX is built around one core idea: **keep your daily timetable clean by grouping small steps inside one Main Activity**, and **keep your weekly routine template separate from daily completion history**.

```text
Monthly Routine (Date Range + Skipped Dates)
  └── Weekly Routine (Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday)
        └── Main Activity (One card on your schedule: Name, Time, Duration, Category, Notes)
              └── Sub-Activities (Nested steps inside the card with their own checkboxes)
                    │
                    ▼  Generates independent daily copies
Daily Activity Instance (tasks) + Daily Sub-Activities (task_sub_activities)
  ├── Sub-Activity Completion: checked/unchecked individually
  └── Main Activity Completion: checked/unchecked manually by you (never automatic)
```

### What happens when you edit at each level?

| What you edit | What changes | What stays untouched |
| :--- | :--- | :--- |
| **One generated Daily Activity** (on Dashboard, Planner, or Calendar) | Updates **only that date** and marks it `Routine (Edited)` (`is_routine_exception = true`). | Your Weekly Routine template, all other dates, and past completion history. |
| **An individual Sub-Activity** inside a Daily Activity | Adds, edits, reorders, deletes, or checks off that step on **that date only**. Structural edits mark that day as customized. | Your Weekly Routine template and other days' sub-activities. |
| **A Weekly Routine template** (followed by *Save & Apply to Future Dates*) | Updates **future uncompleted, non-customized activities** (from today onward) that have no completed sub-activities yet. | Past dates, completed Main Activities, customized `Routine (Edited)` days, and tasks with completed sub-activities. |

---

## 2. Getting Started & Account Setup

### Authentication & Onboarding (`/signup`, `/login`, `/forgot-password`, `/reset-password`, `/onboarding`)
1. **What it is**: Secure email/password sign-up and sign-in powered by Supabase Auth, plus a one-time profile setup screen.
2. **Why it is useful**: Keeps every routine, activity, reflection, and habit private to your account using Row Level Security (RLS).
3. **What problem it solves**: Protects your personal schedule from unauthorized access and syncs across devices.
4. **When to use it**: When creating your account, logging in on a device, or resetting a forgotten password.
5. **Step by step**:
   - Open `/signup`, enter your **Full Name**, **Email**, and **Password** (minimum 8 characters), and confirm your email if required.
   - On `/onboarding`, enter your **Full Name**, **Daily Wake Time**, **Daily Sleep Time**, and **Daily Focus Goal (hours)**.
   - Click **Save & Enter Dashboard**.
   - On your first visit to `/dashboard`, an **8-step Interactive Walkthrough** opens automatically (you can skip it anytime or replay it from **Help & Guide**).
6. **What happens after saving**: Your profile, default settings, and 7 starter categories (`Personal`, `Learning`, `Health & Fitness`, `Work`, `Projects`, `Reading`, `Other`) are initialized automatically.

---

## 3. Dashboard (`/dashboard`) & How Metrics Are Calculated

1. **What it is**: Your daily home screen showing today's date, a live ticking clock in your configured timezone, today's Main Activity progress bar, 5 summary cards, **Today's Timetable**, **Upcoming Activities** (next 7 days), and **Workspace Shortcuts**.
2. **Why it is useful**: Shows everything scheduled for today and what is coming up next without clicking through multiple screens.
3. **What problem it solves**: Keeps you focused on today's commitments and honest completion status.
4. **When to use it**: At the start of your day and continuously as you work through your schedule.

### Exact Dashboard Metric Calculations

All Dashboard numbers count **Main Activities only** (sub-activities are tracked separately inside each card and never inflate main counts; rescheduled tasks are excluded):

| Metric | Exact Application Calculation |
| :--- | :--- |
| **Scheduled Today** | Count of active (non-rescheduled) Main Activities with `task_date = today`. |
| **Completed** | Count of today's Main Activities where you **manually checked** the main checkbox (`status = 'Completed'`). |
| **Pending** | Count of today's unchecked Main Activities whose scheduled end time **has not yet passed**. |
| **Missed** | Count of today's Main Activities marked `'Missed'` **OR** still unchecked after their scheduled end time has passed (in your configured timezone). |
| **Completion Rate / Daily Progress** | `Math.round((Completed ÷ Scheduled Today) × 100)` (or `0%` when `Scheduled Today` is `0`). |

> **Realistic Example**: You have 4 Main Activities today: **Exercise** (7:00–8:30 AM), **Learning** (10:00–11:00 AM), **Project Work** (1:00–3:00 PM), and **Reading** (8:00–8:30 PM). At 4:00 PM, you manually completed Exercise and Learning, haven't checked Project Work yet, and Reading hasn't started. The Dashboard shows: `2 / 4 main activities completed – 50%`, `Scheduled Today: 4`, `Completed: 2`, `Pending: 1`, `Missed: 1`.

---

## 4. Main Activities & Sub-Activities

### Creating or Editing a Main Activity
1. **What it is**: One cohesive scheduled block (e.g., `Exercise`, `7:00 AM – 8:30 AM`, `1h 30m`) containing optional nested Sub-Activities.
2. **Step by step**:
   - Click **Add Activity** (on Dashboard, Daily Planner, or Calendar).
   - Enter **Main Activity Name** (required), optional **Description**, and optional **Notes / Instructions**.
   - Pick **Date**, **Start Time**, and **End Time**—or click a quick duration preset (**30m**, **45m**, **1h**, **90m**, **2h**) to calculate the End Time automatically.
   - Check **Task crosses midnight** if the activity ends after 12:00 AM the next morning.
   - Pick **Category** (or click **+ Custom**) and **Priority** (`Low`, `Medium`, `High`, `Critical`).
   - Choose **Reminder** (`No reminder`, `At task start`, `5/10/15 minutes before`) and optional **Recurrence** (`Does not repeat`, `Every day`, `Weekdays`, `Weekends`, `Weekly`).
   - Under **Sub-Activities**, click **Add Sub-Activity** for each step (Name, optional Duration in minutes, optional Notes), reorder with Up/Down arrows, and click **Create Activity**.
3. **Overlap Protection**: If your time slot overlaps another active activity on that date, DisciplineX highlights the conflict so you can adjust times or explicitly confirm keeping the overlap.

### Managing Sub-Activities Inside Any Card
- Click **N steps** / **Sub-tasks** on any Main Activity card to expand or collapse it.
- Inside the expanded area you can:
  - Check or uncheck individual sub-activities (`Progress: X/Y completed (Z%)`).
  - Click **Add Sub-Activity** to append a new step inline.
  - Click the **Edit** icon on any step to update its name, optional duration, or notes.
  - Click **Up / Down** arrows to reorder steps.
  - Click the **Trash** icon to remove a step.

---

## 5. Daily Planner (`/planner`) & Schedule View (`/tasks`)

### Daily Planner (`/planner`)
1. **What it is**: A focused day-by-day workspace combining your Main Activity timetable, search/category/status filters, **Top 3 Priorities** (Most Important Tasks), and **Daily Notes**.
2. **When to use it**: Every morning to review your day and confirm your Top 3 Priorities, and throughout the day to reschedule or update tasks.
3. **Step by step**:
   - Switch days using `<`, the date picker, `>`, **Today**, or **Tomorrow**.
   - Filter activities by keyword, Category, or Status (`All`, `Pending`, `Completed`, `Missed`).
   - Use **Start / Pause** on a card to track live focus seconds, **Reschedule** (`↻`) to move an unfinished task to a future date/time while preserving historical records, **Edit**, or **Delete**.
   - Fill in **Priority #1–#3** and **Daily Notes**, then click **Save Priorities**.

### Schedule & Tasks (`/tasks`)
- Accessible at `/tasks` for multi-period browsing across **Day**, **Week** (7-column Mon–Sun grid), and **Month** views with Category, Priority, Status, and Search filters.

---

## 6. Weekly & Monthly Routine Builder (`/routines`)

1. **What it is**: A 2-part planner where you configure a **Monday–Sunday Weekly Routine** (with different Main Activities and Sub-Activities per weekday) and apply it to any **Month or Custom Date Range** while optionally **skipping selected dates**.
2. **Why it is useful**: Lets Monday look completely different from Tuesday while generating a full month of daily cards in one click.
3. **What problem it solves**: Eliminates repetitive manual scheduling without overwriting your completed history when plans evolve.
4. **Step by step — Creating a Weekly & Monthly Routine**:
   - Open **Monthly Routine** (`/routines`) and click **Create Weekly Routine**.
   - Enter a **Routine Name** and optional **Description**.
   - Pick a **Quick Month Preset** (e.g., `2026-12`) or set custom **Start Date** and **End Date**.
   - Optionally select dates under **Skip Selected Dates** (e.g., `2026-12-25`) and click **Skip Date**.
   - Click each weekday tab (**Mon**, **Tue**, **Wed**, **Thu**, **Fri**, **Sat**, **Sun**) and add that weekday's Main Activities and nested Sub-Activities. (Optional: click **Copy to Other Days** to duplicate one day's setup to other days before customizing.)
   - Review the live generation preview and click **Save Routine & Generate Schedule**.
5. **Generating Another Month or Date Range Later**:
   - Click **Generate** on any saved routine card, pick a new month or date range (and any skipped dates), and click **Generate Daily Activities**. Existing tasks are never duplicated.
6. **Updating a Weekly Routine for Future Dates**:
   - Click the **Edit** icon on a routine card and update any weekday's Main Activities or Sub-Activities.
   - Under **Apply Weekly Template Changes To**, explicitly choose one of three options:
     - **Today & future uncompleted activities** (default): replaces future uncompleted, uncustomized activities from today onward while preserving `Completed` tasks, tasks with completed sub-activities, and `Routine (Edited)` exceptions.
     - **Tomorrow & future uncompleted activities**: leaves all of today's schedule intact and updates from tomorrow onward.
     - **Save weekly template only**: saves template edits without changing any already-scheduled days.
   - Click **Save & Apply to Future Dates** (or **Save Weekly Template**).

> **Realistic Example**:
> - **Monday**: `Exercise` (7:00–8:30 AM: Dumbbell workout, Squats, Push-ups, Stretching) + `Learning` (10:00–11:00 AM: Python, Practice problems).
> - **Tuesday**: `Personal Development` (7:00–8:30 AM: Reading, Note-taking, Revision).
> - Generate for **December 2026** (skipping Dec 25). Every Monday receives Exercise + Learning, and every Tuesday receives Personal Development.

---

## 7. Calendar & Monthly Overview (`/calendar`)

1. **What it is**: A full-month visual calendar paired with a **Selected Date Detail Panel** and 5 monthly KPI cards (`Monthly Completion %`, `Total Scheduled`, `Completed`, `Pending`, `Missed`).
2. **How to read calendar cells**:
   - Top-right ratio: `completed/total` Main Activities on that day.
   - Dots: **Green** = completed, **Amber** = pending, **Red** = missed.
3. **Step by step**:
   - Use `<` / `>` or **Today** to switch months.
   - Click any date cell to view all Main Activities for that date on the right.
   - Expand any card to view or toggle its sub-activities, check off the Main Activity, edit it, or click **Add Activity** to schedule something directly on that date.

---

## 8. Completion Tracking Rules (Manual Control)

1. **Sub-Activity Completion**:
   - Each sub-activity has its own manual checkbox (`is_completed`, `completed_at`).
   - Updates the parent card's progress bar (`3/4 completed (75%)`).
   - **Never automatically completes the Main Activity**, even at `100%`.
2. **Main Activity Completion**:
   - Controlled strictly by the Main Activity's own checkbox (`status = 'Completed'`, `completed_at`).
   - **Never automatically completes** when its scheduled end time passes (instead, overdue unchecked tasks display as `Missed`).
   - Can be checked manually even if some sub-activities remain unchecked.
   - Unchecking reverts the Main Activity to Pending (`Not Started`) while preserving historical completion logs (`task_completion_records`) and keeping sub-activity check states intact.

---

## 9. Productivity Analytics (`/analytics`)

1. **What it is**: Real-time charts, category statistics, and a monthly heatmap computed strictly from your Main Activities.
2. **How to use it**:
   - Pick any **Reference Date** (or click any day cell inside the Monthly Heatmap to jump there).
   - **Top 6 Cards**: `Daily Rate`, `Weekly Rate` (Mon–Sun of selected week), `Monthly Rate`, `Completed Total`, `Pending Total`, `Missed Total`.
   - **4 Insight Cards**: `Planned vs Completed (Week)` hours, `Most Productive Day (Week)`, `Top Monthly Days`, and `Most Missed Category (Week)`.
   - **Charts**:
     - **Weekly Completed vs Missed Activities (Bar Chart)**: Compare Green (Completed), Amber (Pending), and Red (Missed) bars across Mon–Sun to spot weak weekdays.
     - **Planned Time vs Completed Hours (Line Chart)**: Compare how many hours you scheduled vs how many hours you actually completed/tracked each weekday.
     - **Category-Wise Completion (Stacked Bar + Breakdown Table)**: See which categories (e.g. `Learning`, `Health & Fitness`, `Work`) have high completion rates vs high miss counts.
     - **Monthly Task Completion Heatmap**: Shows every day of the month shaded by completion rate (`0%` empty, `<35%` level 1, `35–64%` level 2, `65–89%` level 3, `≥90%` level 4) plus your **Consistency Score** (`% of active days with ≥70% completion`).

---

## 10. Habits (`/habits`), Daily Report (`/report`) & Notifications

- **Habits (`/habits`)**: Track recurring habits with custom scheduled days (`Sun`–`Sat`). Streaks (`Current Streak`, `Longest Streak`) only require your scheduled days—rest days never break your streak! Includes a clickable **14-Day Completion Calendar**.
- **Daily Report (`/report`)**: End-of-day accountability page showing daily metrics, `Incomplete Tasks`, `Reasons for Missed Tasks`, a 1–5 star rating, and 4 reflection prompts saved persistently per date.
- **Notifications (Bell icon in top bar)**:
  - Evaluates reminders every 60 seconds while DisciplineX is open for:
    - **Upcoming** activities (respecting each activity's reminder setting, and skipping activities explicitly set to **No reminder**),
    - **Overdue** activities (past scheduled end time while still `Not Started` or `In Progress`, including cross-midnight activities),
    - **Morning Planning Check-in** and **Evening Accountability Review** windows configured in Settings.
  - Reminders are persisted and deduplicated per day in the `notifications` table so clicking the Bell always shows your reminder history.
  - **Browser Notifications limitation**: Optional Web Notifications require permission (requested only when you click **Enable Browser Notifications** or toggle the switch in Settings) and **only fire while DisciplineX is open in a browser tab**. Closed-browser or sleeping-device push alerts require a Service Worker + Web Push delivery backend, which is not currently implemented.

---

## 11. Categories, Settings & Themes (`/settings`)

- **Personal Profile**: Update Full Name, Wake Time, Sleep Time, and Daily Focus Goal.
- **Task Categories**: View the 7 default categories or add/delete custom categories (also creatable inline via **+ Custom** in the activity modal).
- **Appearance (Light / Dark / System)**:
  - Switch anytime from the **Settings → Appearance** cards or the **Sun/Moon menu** in the top bar (also available on Login, Signup, Landing, and Onboarding).
  - **Light**: Warm Cream & Espresso interface.
  - **Dark**: Slate Navy (`#0F1117` / `#1C2230`) with Warm Amber accents.
  - **System**: Follows your operating system preference automatically.
  - Persists immediately without page refresh across reloads, logout, and login.
- **Time Format & Timezone**: Choose `12-hour (AM/PM)` or `24-hour` and pick your timezone (or click **Use browser timezone**).
- **CSV Export**: Download all tasks and daily reflections as a CSV spreadsheet from **Settings → Export Productivity CSV**.

---

## 12. Common Mistakes & Troubleshooting

1. **"I checked all sub-activities, why isn't the Main Activity Completed?"**
   - **Intentional design (verified)**: DisciplineX separates sub-activity step progress (`3/4 completed = 75%`) from Main Activity completion. Checking all sub-activities never auto-completes the Main Activity, and unchecking a sub-activity later updates step progress without unchecking the Main Activity. Check the Main Activity's own checkbox manually when finished.
2. **"Why does an activity say Missed even though I didn't mark it Missed?"**
   - **Intentional derived status (verified)**: Any unchecked Main Activity (`Not Started` or `In Progress`) remains `Pending` up to and including its scheduled end minute, then displays `Missed` starting 1 minute after its scheduled end time (using your configured timezone in **Settings → Timezone**, including DST and cross-midnight schedules).
   - **Manual control preserved**: DisciplineX never overwrites your manual completion state. You can still check off an overdue activity manually at any time to turn it into `Completed`, and a `Completed` activity never becomes `Missed`.
   - **What to check**: Open **Settings → Timezone**, click **Use browser timezone**, and click **Save Preferences** if your local clock and `Missed` boundary appear shifted.
3. **"A red banner says Database Migration Required on Monthly Routine."**
   - **How detection works**: Monthly Routine (`/routines`) shows this banner only when Supabase returns a missing-table or missing-column database error (`PGRST205`, `PGRST204`, `42P01`, `42703`, or `"does not exist"`). Non-schema errors display a connection/load error instead of a false migration warning.
   - **Exact 5-migration sequence** (run in **Supabase Dashboard → SQL Editor** in chronological order; **never** drop tables, truncate rows, or reset your project):
     1. `supabase/migrations/20261204000001_initial_schema.sql` — core tables (`profiles`, `user_settings`, `tasks`, `task_completion_records`, `daily_goals`, `daily_reflections`, `habits`, `habit_completions`, `notifications`) + initial RLS.
     2. `supabase/migrations/20261204000002_security_and_hardening.sql` — child-table RLS parent ownership checks & indexes.
     3. `supabase/migrations/20261204000003_personal_productivity_and_routines.sql` — `task_categories`, `routines`, `routine_activities`, and `tasks.routine_id` / `routine_activity_id` / `is_routine_exception`.
     4. `supabase/migrations/20261205000001_hierarchical_activities_and_weekly_routines.sql` — `routines.skipped_dates`, `routine_activities.weekday` / `notes`, `routine_sub_activities`, and `task_sub_activities`.
     5. `supabase/migrations/20261205000002_fix_tasks_rls_recursion.sql` — replaces the self-referencing `tasks` RLS check with `public.user_owns_task(uuid)` to prevent PostgreSQL `42P17` infinite recursion errors on task inserts/updates.
   - **Safe SQL verification query** (read-only):
     ```sql
     select tablename, rowsecurity
     from pg_tables
     where schemaname = 'public'
     order by tablename;
     ```
4. **"I edited one day's activity, then updated my Weekly Routine, and that day didn't change."**
   - **Intentional protection (verified)**: Editing a generated daily activity's details or adding/editing/reordering/deleting its sub-activities marks only that daily instance as `Routine (Edited)` (`is_routine_exception = true`).
   - Your weekly template stays unchanged when you edit a single day, and updating the weekly template later (choosing **Today & future** or **Tomorrow & future**) updates only uncompleted, uncustomized future dates—never overwriting `Completed` activities or `Routine (Edited)` days, and never creating duplicates.
5. **"Browser notifications didn't appear while my browser was closed."**
   - **Current capability & limitation (verified)**: In-app reminders are stored in `notifications` and shown inside the top-bar **Bell** menu whenever you open DisciplineX, and optional desktop notifications fire while an application tab is open (with permission granted).
   - **Not currently supported**: Closed-browser or sleeping-device push alerts are **not** supported because DisciplineX does not include a Service Worker + Web Push subscription/delivery backend. To support closed-browser alerts in the future, a Web Push service worker (`sw.js`), VAPID keys, push subscription table, and scheduled backend sender would be required.
