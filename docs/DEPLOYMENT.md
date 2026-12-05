# DisciplineX Deployment Guide (Supabase + GitHub + Vercel)

Follow these 10 steps in order to deploy DisciplineX securely to production.

---

## 1. Create a Supabase Project

1. Log in to [supabase.com](https://supabase.com) and click **New Project**.
2. Choose your organization, name the project (e.g. `disciplinex-prod`), set a strong database password, and select the region closest to your primary location (e.g. Mumbai `ap-south-1`).
3. Wait for project provisioning to complete.

## 2. Run Database Migrations

Open **SQL Editor -> New Query** in your Supabase Dashboard and execute the migration scripts **in order**:

1. **Initial Schema**: Paste and run the full contents of
   `supabase/migrations/20261204000001_initial_schema.sql`
2. **Security & RLS Hardening**: Paste and run the full contents of
   `supabase/migrations/20261204000002_security_and_hardening.sql`
3. **Personal Productivity, Custom Categories & Monthly Routines**: Paste and run the full contents of
   `supabase/migrations/20261204000003_personal_productivity_and_routines.sql`
4. **Hierarchical Activities, Sub-Activities & Weekday Routines**: Paste and run the full contents of
   `supabase/migrations/20261205000001_hierarchical_activities_and_weekly_routines.sql`
5. **Fix `tasks` RLS Self-Recursion (`42P17`)**: Paste and run the full contents of
   `supabase/migrations/20261205000002_fix_tasks_rls_recursion.sql`
6. **Hardened Split `tasks` RLS Policies**: Paste and run the full contents of
   `supabase/migrations/20261205000003_tasks_rls_split_and_hardening.sql`

> **Safety Note:** Never drop existing tables, truncate rows, or reset your project. All 6 migrations are additive/idempotent. If a migration was already applied, do not wipe data—run only the missing or newer migration script(s).

Verify in **Database -> Tables** (or via SQL Editor) that RLS is enabled on all 14 user tables: `profiles`, `user_settings`, `task_categories`, `routines`, `routine_activities`, `routine_sub_activities`, `tasks`, `task_sub_activities`, `task_completion_records`, `daily_goals`, `daily_reflections`, `habits`, `habit_completions`, and `notifications`.

Safe read-only verification query for Supabase SQL Editor:

```sql
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
```

## 3. Configure Supabase Authentication

1. Go to **Authentication -> Providers -> Email** and confirm **Email** is enabled (enable **Confirm email** for production security).
2. Go to **Authentication -> URL Configuration**:
   - **Site URL**: `http://localhost:3000` (during local dev; update to your Vercel URL in Step 9)
   - **Redirect URLs**: Add `http://localhost:3000/auth/callback`

## 4. Obtain Credentials & Configure Environment Variables

In Supabase Dashboard, go to **Project Settings -> API** (or **Connect -> App Frameworks -> Next.js**):
- Copy **Project URL** -> `NEXT_PUBLIC_SUPABASE_URL`
- Copy **anon / public key** (or Publishable key) -> `NEXT_PUBLIC_SUPABASE_ANON_KEY`

> Never use or expose `service_role` keys in `.env.local` or Vercel client environment variables. All authorization is enforced via Supabase Auth + Row Level Security.

For local development, copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Populate `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

## 5. Push the Project to GitHub

Confirm `.env.local` is untracked (`.gitignore` excludes `.env*`), then commit and push:

```bash
git status
git add .
git commit -m "Prepare DAYTRACK for Supabase and Vercel deployment"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

## 6. Import the Repository into Vercel

1. Log in to [vercel.com](https://vercel.com) and click **Add New -> Project**.
2. Select your GitHub repository containing DAYTRACK.
3. Confirm **Framework Preset** is **Next.js** and **Build Command** is `next build`.

## 7. Add Production Environment Variables in Vercel

In the Vercel project configuration (**Settings -> Environment Variables**), add for **Production** (and Preview if desired):

- `NEXT_PUBLIC_SUPABASE_URL` = your Supabase Project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` = your Supabase anon public key
- `NEXT_PUBLIC_SITE_URL` = `https://<your-vercel-project>.vercel.app` (update once domain is assigned if needed)

## 8. Deploy on Vercel

1. Click **Deploy** in Vercel.
2. Confirm the build completes cleanly (`npm run build` / `next build`) with zero errors and note your assigned production URL (e.g. `https://daytrack-xyz.vercel.app`).

## 9. Configure the Final Vercel Domain in Supabase

1. Return to **Supabase Dashboard -> Authentication -> URL Configuration**.
2. Update **Site URL** to `https://<your-vercel-project>.vercel.app`.
3. Add `https://<your-vercel-project>.vercel.app/auth/callback` to **Redirect URLs** (keep `http://localhost:3000/auth/callback` if you still develop locally).
4. Update `NEXT_PUBLIC_SITE_URL` in Vercel if the assigned domain changed, and redeploy if needed.

## 10. Test Production Authentication & Database Operations

Verify end-to-end on your live Vercel URL:
1. **Unauthenticated protection**: Visit `/dashboard` while signed out -> redirects to `/login?next=%2Fdashboard`.
2. **Sign up & Email confirmation**: Register a fresh account -> confirm email -> verify redirect to `/onboarding` -> save profile & target dates.
3. **Persistence & Refresh**: Refresh `/dashboard`, `/tasks`, `/planner`, `/placement`, `/analytics`, `/habits`, `/report`, `/settings` -> session persists without errors.
4. **Task & Accountability Flow**: Create a task, test overlap warning, start/pause timer, complete a task, log a missed task reason, reschedule a task, and verify records persist after reload.
5. **Routines, Calendar & Habits**: Create a one-month routine on `/routines`, verify tasks appear on `/calendar`, edit one day's task independently, and check off habits on `/habits`.
6. **Password Reset & Logout**: Test `/forgot-password` -> email link -> `/reset-password` -> sign out -> verify `/login` cannot bypass protected routes.
7. **Notifications**: Enable browser notifications optionally from the Notification bell or Settings; note that standard browser notifications require an active open tab and are not guaranteed when the browser is closed or suspended.
