# Deploy `admin-staff` Edge Function (Mac)

Run these from the project root (the folder containing `.env.local`). The
Supabase CLI reads the project ref from `.env.local` (VITE_SUPABASE_URL),
so no `--project-ref` is needed once linked.

```bash
# 1. One-time: install CLI + link to the project (paste DB password when asked)
npm install -g supabase
npx supabase link

# 2. Set the secrets the function needs (service role key comes from
#    Supabase Dashboard -> Settings -> API. It stays server-side only.)
npx supabase secrets set SUPABASE_SERVICE_ROLE_KEY=<paste-service-role-key>

# 3. Deploy the function
npx supabase functions deploy admin-staff
```

After a successful deploy the Team tab's "Invite staff" and row saves start
working. Before deploy, the UI shows "The admin-staff Edge Function is not
deployed yet."

> Note: run `supabase/migrations/0004_team_churn_and_controls.sql` in the
> SQL Editor BEFORE relying on the Team tab — the function needs the
> `is_admin()` helper and the updated `profiles` SELECT policies.
