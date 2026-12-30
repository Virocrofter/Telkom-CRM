# Telekoms Wireless CRM

Lead & install pipeline CRM for Telekoms Wireless (Durban). Vite + React + TypeScript frontend,
Supabase (Postgres + Auth + Realtime) backend, TanStack Query, dnd-kit drag & drop.

## Setup

1. **Environment file**
   ```bash
   cp .env.example .env.local
   ```
   Fill in from Supabase **Project Settings → API** (or **Connect → API Keys**):
   - `VITE_SUPABASE_URL` — your Project URL
   - `VITE_SUPABASE_ANON_KEY` — the **anon public** key

   Never put a service_role key in any `VITE_` variable — the browser only uses the anon key.

2. **Database**
   - Open the Supabase **SQL Editor** and run `supabase/migrations/0001_initial_schema.sql`
     (creates tables, triggers, RLS policies, realtime publication).
   - Then run `supabase/seed.sql` for demo leads, notes and ad spend (safe to re-run).

3. **Disable sign-ups**
   - Supabase **Authentication → Sign In / Providers**: turn OFF
     "Allow new users to sign up". Users are created by admins only.

4. **Create the first admin**
   - **Authentication → Users → Add user → Create new user** (enable **Auto Confirm**).
   - Copy that user's UUID, then run once in the SQL Editor (the app also shows this
     snippet on the "Profile not provisioned" screen):
     ```sql
     insert into public.profiles (id, full_name, role)
     values ('<user-uuid>', 'Admin', 'admin');
     ```

5. **Run locally**
   ```bash
   npm install
   npm run dev
   ```

## Notes

- `npm run build` / `npx tsc --noEmit` must pass before committing.
- Soft deletes set `leads.deleted_at` (manager/admin only; enforced at the UI, and the RLS
  manager policy in `0001_initial_schema.sql`). There is intentionally no DELETE policy.
- Ad spend CPL on the Dashboard is an all-time recorded-spend basis; date-filtered CPL
  arrives in Batch 2.
