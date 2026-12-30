// Telekoms Wireless CRM — admin staff management Edge Function (Deno).
// Identity ALWAYS comes from the caller's Supabase JWT (never the request body).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ROLES = ['admin', 'manager', 'agent', 'viewer'];

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { status: 200, headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return json({ error: 'Missing server environment variables (check SUPABASE_SERVICE_ROLE_KEY in function logs).' }, 500);
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Missing authorization' }, 401);

    // User-scoped client: validates the real caller JWT via auth.getUser().
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) {
      return json({ error: 'Invalid or expired session. Sign out and back in, then retry.' }, 401);
    }
    const callerId = userData.user.id;

    // Service-role client for admin operations.
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Caller must be an active admin (checked server-side, not from the body).
    const { data: callerProfile, error: profileError } = await adminClient
      .from('profiles')
      .select('id, role, active')
      .eq('id', callerId)
      .maybeSingle();
    if (profileError) return json({ error: `Profile lookup failed: ${profileError.message}` }, 500);
    if (!callerProfile || callerProfile.role !== 'admin' || !callerProfile.active) {
      return json({ error: 'Only an active admin can manage staff.' }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const action = typeof body.action === 'string' ? body.action : '';

    if (action === 'invite') {
      const email = String(body.email ?? '').trim();
      const password = String(body.password ?? '');
      const fullName = String(body.full_name ?? '').trim();
      const role = String(body.role ?? '');
      const phone = String(body.phone ?? '').trim();

      if (!fullName) return json({ error: 'Full name is required.' }, 400);
      if (!email.includes('@')) return json({ error: 'A valid email is required.' }, 400);
      if (password.length < 8) return json({ error: 'Password must be at least 8 characters.' }, 400);
      if (!ROLES.includes(role)) return json({ error: `Role must be one of: ${ROLES.join(', ')}` }, 400);

      const { data: created, error: createError } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
      if (createError || !created.user) {
        return json({ error: createError?.message ?? 'Could not create auth user.' }, 400);
      }

      const { error: upsertError } = await adminClient
        .from('profiles')
        .upsert({ id: created.user.id, full_name: fullName, role, phone, active: true });
      if (upsertError) {
        // Roll back the orphan auth user so a retry isn't blocked by
        // "user already registered".
        await adminClient.auth.admin.deleteUser(created.user.id).catch(() => {});
        return json({ error: `Profile creation failed: ${upsertError.message}` }, 500);
      }

      return json({ ok: true, user_id: created.user.id, message: `Staff account created for ${email}.` }, 200);
    }

    if (action === 'update') {
      const targetId = String(body.user_id ?? '').trim();
      if (!targetId) return json({ error: 'user_id is required.' }, 400);

      // Whitelist-only update payload — never spread raw body into the DB.
      const updates: Record<string, unknown> = {};
      if (typeof body.full_name === 'string' && body.full_name.trim()) updates.full_name = body.full_name.trim();
      if (typeof body.phone === 'string') updates.phone = body.phone.trim();
      if (body.role !== undefined) {
        const role = String(body.role);
        if (!ROLES.includes(role)) return json({ error: `Role must be one of: ${ROLES.join(', ')}` }, 400);
        updates.role = role;
      }
      if (body.active !== undefined) {
        if (typeof body.active !== 'boolean') return json({ error: 'active must be a boolean.' }, 400);
        updates.active = body.active;
      }
      if (Object.keys(updates).length === 0) return json({ error: 'No valid fields to update.' }, 400);

      const { data: target, error: targetError } = await adminClient
        .from('profiles')
        .select('role, active')
        .eq('id', targetId)
        .maybeSingle();
      if (targetError) return json({ error: `Profile lookup failed: ${targetError.message}` }, 500);
      if (!target) return json({ error: 'Staff profile not found.' }, 404);

      // Last-active-admin lockout guard.
      const demotingAdmin =
        target.role === 'admin' &&
        target.active &&
        ((updates.active === false) || (updates.role !== undefined && updates.role !== 'admin'));
      if (demotingAdmin) {
        const { count, error: countError } = await adminClient
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'admin')
          .eq('active', true)
          .neq('id', targetId);
        if (countError) return json({ error: `Admin count failed: ${countError.message}` }, 500);
        if ((count ?? 0) === 0) {
          return json({ error: 'Cannot remove the last active admin account.' }, 409);
        }
      }

      const { data: profile, error: updateError } = await adminClient
        .from('profiles')
        .update(updates)
        .eq('id', targetId)
        .select('id, full_name, role, active, phone, created_at')
        .single();
      if (updateError) return json({ error: updateError.message }, 400);

      return json({ ok: true, profile }, 200);
    }

    return json({ error: `Unknown action: ${action || '(missing)'}` }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
