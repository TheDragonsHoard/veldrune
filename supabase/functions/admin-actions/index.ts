/*
  admin-actions: the few admin actions that need Supabase's Auth admin API, which
  only the service role can call (disabling a sign-in, resending a sign-up or an
  invitation). Everything else is a security definer function that the browser
  calls directly, so the service role is never in the app.

  The caller's own JWT is checked first, then platform_admins, and only then is
  the service role made. Every action needs a reason and writes admin_audit_log
  before it does anything, so a mistake is always attributable.

  POST { action: 'disable_user' | 'enable_user' | 'resend_signup' | 'resend_invite',
         userId?: string, email?: string, reason: string }
*/
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

interface Body {
    action?: string;
    userId?: string;
    email?: string;
    reason?: string;
}

Deno.serve(async (request) => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (request.method !== 'POST') return json({ error: 'POST only' }, 405);

    let body: Body;
    try {
        body = await request.json();
    } catch {
        return json({ error: 'Expected JSON' }, 400);
    }

    const action = body.action ?? '';
    const reason = (body.reason ?? '').trim();
    if (reason.length < 10) return json({ error: 'Give a reason of at least 10 characters.' }, 400);

    // Who is asking, from their own token. Never from the body.
    const authorization = request.headers.get('Authorization');
    if (!authorization) return json({ error: 'Not signed in' }, 401);
    const asCaller = createClient(SUPABASE_URL, ANON_KEY, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false },
    });
    const { data: userData, error: userError } = await asCaller.auth.getUser();
    const adminId = userData?.user?.id;
    if (userError || !adminId) return json({ error: 'Not signed in' }, 401);

    const admin: SupabaseClient = createClient(SUPABASE_URL, SERVICE_KEY, {
        auth: { persistSession: false },
    });

    const { data: allowed } = await admin.from('platform_admins').select('user_id').eq('user_id', adminId).maybeSingle();
    if (!allowed) return json({ error: 'Not permitted' }, 403);

    const targetKind = action.endsWith('signup') || action.endsWith('user') ? 'user' : 'user';
    const targetId = body.userId ?? body.email ?? '';
    if (!targetId) return json({ error: 'Say which account' }, 400);

    // The log comes first: an action that can't be recorded doesn't happen.
    const { error: logError } = await admin.rpc('admin_log_service', {
        p_admin_user: adminId,
        p_action: `auth.${action}`,
        p_target_kind: targetKind,
        p_target_id: targetId,
        p_reason: reason,
    });
    if (logError) return json({ error: logError.message }, 500);

    try {
        if (action === 'disable_user' || action === 'enable_user') {
            if (!body.userId) return json({ error: 'Say which account' }, 400);
            const { error } = await admin.auth.admin.updateUserById(body.userId, {
                // A far-future ban is how Supabase disables a sign-in; lifting it
                // re-enables the account with its history intact.
                ban_duration: action === 'disable_user' ? '876000h' : 'none',
            });
            if (error) return json({ error: error.message }, 500);
            return json({ ok: true });
        }

        if (action === 'resend_signup') {
            if (!body.email) return json({ error: 'Say which address' }, 400);
            const { error } = await admin.auth.resend({ type: 'signup', email: body.email });
            if (error) return json({ error: error.message }, 500);
            return json({ ok: true });
        }

        if (action === 'resend_invite') {
            if (!body.email) return json({ error: 'Say which address' }, 400);
            const { error } = await admin.auth.admin.inviteUserByEmail(body.email, {
                redirectTo: `${Deno.env.get('APP_URL') ?? SUPABASE_URL}/app`,
            });
            // Already signed up counts as delivered: they can sign in.
            if (error && !/already/i.test(error.message)) return json({ error: error.message }, 500);
            return json({ ok: true });
        }

        return json({ error: 'Unknown action' }, 400);
    } catch (err) {
        return json({ error: err instanceof Error ? err.message : 'Something went wrong' }, 500);
    }
});
