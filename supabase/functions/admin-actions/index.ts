/*
  admin-actions: the few admin actions that need Supabase's Auth admin API, which
  only the service role can call (disabling a sign-in, resending a sign-up or an
  invitation). Everything else is a security definer function that the browser
  calls directly, so the service role is never in the app.

  The caller's own JWT is checked first, then platform_admins, and only then is
  the service role made. Every action needs a reason and writes admin_audit_log
  before it does anything, so a mistake is always attributable.

  POST { action: 'disable_user' | 'enable_user' | 'resend_signup' | 'resend_invite' |
         'send_password_reset',
         userId?: string, email?: string, reason: string }

  Support replies also send by email (support_inbox_phase13):
  POST { action: 'email_reply', eventId: string, reason: string }
  It sends only when the reporter asked for email notices and RESEND_API_KEY is
  set, and records sent, failed or skipped on the reply itself. The sender is
  "Veldrune Support <admin@veldruneapp.com>" unless SUPPORT_EMAIL_FROM says
  otherwise (a verified domain in Resend).
*/
import { serve } from '../_shared/serve.ts';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

interface Body {
    action?: string;
    userId?: string;
    email?: string;
    eventId?: string;
    reason?: string;
}

/**
 * Closes someone else's account with the same rules the person's own close
 * uses (admin_close_account runs close_my_account_base as them), then deletes
 * the sign-in. A household that would lose its only Host refuses, changing
 * nothing.
 */
async function deleteUserAccount(admin: SupabaseClient, userId: string, reason: string) {
    if (!userId) return json({ error: 'Say which account' }, 400);

    const { error } = await admin.rpc('admin_close_account', { p_user: userId, p_reason: reason });
    if (error) return json({ error: error.message }, /Only a platform admin/.test(error.message) ? 403 : 400);

    const { error: authError } = await admin.auth.admin.deleteUser(userId);
    if (authError) return json({ error: authError.message }, 500);

    return json({ ok: true });
}

/**
 * Sends a written reply to the reporter's inbox, if they asked for that. The
 * bell copy is already there, so a skip or a failure loses nothing: it only
 * means no email went out. The outcome is stored on the reply so the thread
 * can show it.
 */
async function sendReplyEmail(admin: SupabaseClient, adminId: string, eventId: string, reason: string) {
    if (!eventId) return json({ error: 'Say which reply' }, 400);

    const { data: event } = await admin
        .from('issue_events')
        .select('id, issue_id, kind, body')
        .eq('id', eventId)
        .maybeSingle();
    if (!event || event.kind !== 'reply') return json({ error: 'That reply is gone.' }, 404);

    const { data: issue } = await admin
        .from('issues')
        .select('id, title, reporter_user_id, reporter_person_id')
        .eq('id', event.issue_id)
        .maybeSingle();
    if (!issue) return json({ error: 'That report is gone.' }, 404);

    const { error: logError } = await admin.rpc('admin_log_service', {
        p_admin_user: adminId,
        p_action: 'support.reply.email',
        p_target_kind: 'issue',
        p_target_id: issue.id,
        p_reason: reason,
    });
    if (logError) return json({ error: logError.message }, 500);

    let delivery: 'sent' | 'failed' | 'skipped' = 'skipped';
    let failure: string | null = null;
    let deliveryId: string | null = null;

    if (issue.reporter_user_id) {
        const { data: person } = await admin
            .from('people')
            .select('email_notices')
            .eq('id', issue.reporter_person_id)
            .maybeSingle();

        if (person?.email_notices) {
            const { data: userData } = await admin.auth.admin.getUserById(issue.reporter_user_id);
            const to = userData?.user?.email;
            const key = Deno.env.get('RESEND_API_KEY');

            if (to && key) {
                const from = Deno.env.get('SUPPORT_EMAIL_FROM') ?? 'Veldrune Support <admin@veldruneapp.com>';
                try {
                    const answer = await fetch('https://api.resend.com/emails', {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            from,
                            to: [to],
                            subject: `About your report: ${issue.title}`,
                            text:
                                `${event.body}\n\n— Veldrune Support\n\n` +
                                'You asked for email copies of support replies. Turn this off in Veldrune under Your profile > Notifications.',
                        }),
                    });
                    if (answer.ok) {
                        delivery = 'sent';
                        const sent = (await answer.json().catch(() => null)) as { id?: string } | null;
                        deliveryId = sent?.id ?? null;
                    } else {
                        delivery = 'failed';
                        failure = (await answer.text()).slice(0, 500);
                    }
                } catch (err) {
                    delivery = 'failed';
                    failure = err instanceof Error ? err.message : 'The mail service could not be reached.';
                }
            }
        }
    }

    await admin
        .from('issue_events')
        .update({
            delivery,
            delivery_at: new Date().toISOString(),
            delivery_error: failure,
            delivery_id: deliveryId,
        })
        .eq('id', eventId);

    return json({ delivery });
}

serve('admin-actions', async (request) => {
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

    // Email replies resolve their own target (the report) before logging, so
    // the audit entry names the report rather than the reply row.
    if (action === 'email_reply') return await sendReplyEmail(admin, adminId, body.eventId ?? '', reason);
    // Deleting an account logs through admin_close_account() itself, which also
    // runs the person's own close rules before the sign-in is removed.
    if (action === 'delete_user') return await deleteUserAccount(admin, body.userId ?? '', reason);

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

        if (action === 'send_password_reset') {
            if (!body.email) return json({ error: 'Say which address' }, 400);
            const { error } = await admin.auth.resetPasswordForEmail(body.email, {
                redirectTo: `${Deno.env.get('APP_URL') ?? SUPABASE_URL}/app`,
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
