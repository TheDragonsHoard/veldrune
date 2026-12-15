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

  A reporter writing back is checked against the message they wrote, not against
  platform_admins, and emails the team (support_reopen_phase17):
  POST { action: 'notify_reporter_reply', eventId: string }
  The bell copy comes from reply_to_my_issue(); this adds the email, at most once
  per report per five minutes (issues.admins_notified_at).

  The support mailbox can be checked without leaving the dashboard
  (support_digest_extras_phase25):
  POST { action: 'test_support_email' }  sends a test to the admin's own address
  POST { action: 'email_status' }        asks Resend what became of the last email
  Both record the answer through support_note_email(), which only the service
  role may run, so the Issues page can show the last email beside the run times.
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

const mailFrom = () => Deno.env.get('SUPPORT_EMAIL_FROM') ?? 'Veldrune Support <admin@veldruneapp.com>';

/** Records what the mail service said, for the Issues page (best effort). */
async function noteEmail(
    admin: SupabaseClient,
    kind: string,
    to: string | null,
    status: string,
    detail: string | null,
    id: string | null,
) {
    await admin.rpc('support_note_email', {
        p_kind: kind,
        p_to: to,
        p_status: status,
        p_detail: detail?.slice(0, 400) ?? null,
        p_id: id,
    });
}

/** Sends a test email to the signed-in admin, so delivery is proved in place. */
async function testSupportEmail(admin: SupabaseClient, adminId: string, reason: string) {
    const { data } = await admin.auth.admin.getUserById(adminId);
    const to = data?.user?.email ?? null;
    if (!to) return json({ error: 'Your sign-in has no email address.' }, 400);

    const key = Deno.env.get('RESEND_API_KEY');
    if (!key) return json({ error: 'Mail is not set up: RESEND_API_KEY is missing.' }, 400);

    const { error: logError } = await admin.rpc('admin_log_service', {
        p_admin_user: adminId,
        p_action: 'support.email.test',
        p_target_kind: 'support',
        p_target_id: 'test',
        p_reason: reason,
        p_detail: { to },
    });
    if (logError) return json({ error: logError.message }, 500);

    const subject = 'Veldrune test email';
    try {
        const answer = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                from: mailFrom(),
                to: [to],
                subject,
                text:
                    'This is a test from the admin dashboard. If you can read this, the support mailbox can send mail.\n\n' +
                    '— Veldrune Support',
            }),
        });
        const text = await answer.text();
        if (!answer.ok) {
            await noteEmail(admin, 'test', to, 'failed', text.slice(0, 400), null);
            return json({ error: `The mail service refused it: ${text.slice(0, 200)}` }, 502);
        }
        let id: string | null = null;
        try {
            id = (JSON.parse(text) as { id?: string }).id ?? null;
        } catch {
            id = null;
        }
        await noteEmail(admin, 'test', to, 'sent', subject, id);
        return json({ to, status: 'sent' });
    } catch (err) {
        const message = err instanceof Error ? err.message : 'The mail service could not be reached.';
        await noteEmail(admin, 'test', to, 'failed', message, null);
        return json({ error: message }, 502);
    }
}

/** Asks Resend what became of the last support email, and records it. */
async function emailStatus(admin: SupabaseClient) {
    const { data: settings } = await admin
        .from('support_settings')
        .select('last_email_id, last_email_to, last_email_kind')
        .maybeSingle();
    const id = settings?.last_email_id ?? null;
    if (!id) return json({ error: 'There is no email to check yet.' }, 400);

    const key = Deno.env.get('RESEND_API_KEY');
    if (!key) return json({ error: 'Mail is not set up: RESEND_API_KEY is missing.' }, 400);

    try {
        const answer = await fetch(`https://api.resend.com/emails/${id}`, {
            headers: { Authorization: `Bearer ${key}` },
        });
        const text = await answer.text();
        if (!answer.ok) return json({ error: text.slice(0, 200) }, 502);

        const answerBody = JSON.parse(text) as { last_event?: string };
        const event = answerBody.last_event ?? 'sent';
        const status = event === 'delivered' || event === 'opened' || event === 'clicked'
            ? 'delivered'
            : event === 'bounced' || event === 'complained' || event === 'failed'
            ? 'failed'
            : 'sent';
        await noteEmail(admin, settings?.last_email_kind ?? 'unknown', settings?.last_email_to ?? null, status, `Resend: ${event}`, id);
        return json({ status, to: settings?.last_email_to ?? null, kind: settings?.last_email_kind ?? null });
    } catch (err) {
        return json({ error: err instanceof Error ? err.message : 'The mail service could not be reached.' }, 502);
    }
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
    let to: string | null = null;

    if (issue.reporter_user_id) {
        const { data: person } = await admin
            .from('people')
            .select('email_notices')
            .eq('id', issue.reporter_person_id)
            .maybeSingle();

        if (person?.email_notices) {
            const { data: userData } = await admin.auth.admin.getUserById(issue.reporter_user_id);
            to = userData?.user?.email ?? null;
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

    if (delivery !== 'skipped') {
        await noteEmail(admin, 'reply', to, delivery, failure ?? `Reply to ${issue.title}`, deliveryId);
    }

    return json({ delivery });
}

/**
 * Emails the platform admins when a reporter writes on their own report, so a
 * report reopened by its reporter reaches someone who is not in a household
 * (the bell only reaches admins who have one). Best effort: a missing key, a
 * refused send or a throttle loses the email, never the message.
 */
async function notifyAdminsOfReporterReply(service: SupabaseClient, callerId: string, eventId: string) {
    if (!eventId) return json({ error: 'Say which message' }, 400);

    const { data: event } = await service
        .from('issue_events')
        .select('id, issue_id, kind, body')
        .eq('id', eventId)
        .maybeSingle();
    if (!event || event.kind !== 'reporter') return json({ error: 'That message is gone.' }, 404);

    const { data: issue } = await service
        .from('issues')
        .select('id, title, reporter_user_id, admins_notified_at')
        .eq('id', event.issue_id)
        .maybeSingle();
    if (!issue || issue.reporter_user_id !== callerId) return json({ error: 'Not permitted' }, 403);

    // One email per report per five minutes, so a burst of messages cannot use
    // up the mail quota (Resend's free tier allows a hundred a day).
    const last = issue.admins_notified_at ? new Date(issue.admins_notified_at).getTime() : 0;
    if (Date.now() - last < 5 * 60 * 1000) return json({ emailed: 0, throttled: true });

    const key = Deno.env.get('RESEND_API_KEY');
    if (!key) return json({ emailed: 0, skipped: true });

    await service.from('issues').update({ admins_notified_at: new Date().toISOString() }).eq('id', issue.id);

    const { data: admins } = await service.from('platform_admins').select('user_id');
    const recipients: string[] = [];
    for (const admin of admins ?? []) {
        const { data } = await service.auth.admin.getUserById(admin.user_id);
        const email = data?.user?.email;
        if (email) recipients.push(email);
    }
    if (recipients.length === 0) return json({ emailed: 0 });

    const appUrl = (Deno.env.get('APP_URL') ?? SUPABASE_URL).replace(/\/$/, '');
    const from = Deno.env.get('SUPPORT_EMAIL_FROM') ?? 'Veldrune Support <admin@veldruneapp.com>';
    try {
        const answer = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                from,
                to: recipients,
                subject: `Support report: ${issue.title}`,
                text:
                    `The reporter wrote:\n\n${event.body}\n\n` +
                    `Open the support queue: ${appUrl}/admin/issues`,
            }),
        });
        if (!answer.ok) return json({ emailed: 0, error: (await answer.text()).slice(0, 300) });
    } catch (err) {
        return json({ emailed: 0, error: err instanceof Error ? err.message : 'The mail service could not be reached.' });
    }
    return json({ emailed: recipients.length });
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
    // A reporter writing back has no reason to give: the message is checked
    // against its own author below instead.
    const noReason = action === 'notify_reporter_reply' || action === 'email_status';
    if (reason.length < 10 && !noReason) {
        return json({ error: 'Give a reason of at least 10 characters.' }, 400);
    }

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

    if (action === 'notify_reporter_reply') {
        return await notifyAdminsOfReporterReply(admin, adminId, body.eventId ?? '');
    }

    const { data: allowed } = await admin.from('platform_admins').select('user_id').eq('user_id', adminId).maybeSingle();
    if (!allowed) return json({ error: 'Not permitted' }, 403);

    if (action === 'test_support_email') return await testSupportEmail(admin, adminId, reason);
    if (action === 'email_status') return await emailStatus(admin);

    // Email replies resolve their own target (the report) before logging, so
    // the audit entry names the report rather than the reply row.
    if (action === 'email_reply') return await sendReplyEmail(admin, adminId, body.eventId ?? '', reason);
    // Deleting an account logs through admin_close_account() itself, which also
    // runs the person's own close rules before the sign-in is removed.
    if (action === 'delete_user') return await deleteUserAccount(admin, body.userId ?? '', reason);

    // An unknown action is refused before anything is logged.
    const known = ['disable_user', 'enable_user', 'send_password_reset', 'send_sign_in_link', 'resend_signup', 'resend_invite'];
    if (!known.includes(action)) return json({ error: 'Unknown action' }, 400);

    const targetKind = 'user';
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

        if (action === 'send_sign_in_link') {
            if (!body.email) return json({ error: 'Say which address' }, 400);
            // A one-time sign-in link to an existing account only; Auth refuses a
            // disabled (banned) account, so this can't undo a disable.
            const { error } = await admin.auth.signInWithOtp({
                email: body.email,
                options: { shouldCreateUser: false, emailRedirectTo: `${Deno.env.get('APP_URL') ?? SUPABASE_URL}/app` },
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
