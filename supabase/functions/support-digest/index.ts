/*
  support-digest: the email copies of the support summaries, for platform admins
  who have no household. Admins with a household get the same summaries as bell
  notifications from send_support_digest() and send_support_resolved_weekly().

  Called only by pg_cron through pg_net, with x-support-secret. The secret is
  generated in the database (Vault) and read back through support_digest_secret(),
  which only the service role may run, so there is nothing to configure by hand.

  POST { action: 'digest' }  the reports still waiting (daily)
  POST { action: 'weekly' }  the reports resolved in the last seven days
  It sends only when RESEND_API_KEY is set, and never to an admin who turned the
  summaries off. The email names report titles and statuses only: no description,
  no thread.
*/
import { serve } from '../_shared/serve.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

interface SummaryIssue {
    title: string;
    status: string;
    created_at: string;
    updated_at: string;
}

/** "today", "1 day", "4 days": how long the report has been where it is. */
function ageOf(iso: string): string {
    const days = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
    return days === 0 ? 'today' : days === 1 ? '1 day' : `${days} days`;
}

serve('support-digest', async (request) => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (request.method !== 'POST') return json({ error: 'POST only' }, 405);

    const service = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

    const given = request.headers.get('x-support-secret');
    const { data: expected } = await service.rpc('support_digest_secret');
    if (!given || !expected || given !== expected) return json({ error: 'Not permitted' }, 401);

    const payload = (await request.json().catch(() => ({}))) as { action?: string };
    const weekly = payload.action === 'weekly';

    const query = service.from('issues').select('title, status, created_at, updated_at');
    const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const { data: issues, error } = weekly
        ? await query.eq('status', 'resolved').gte('updated_at', sevenDaysAgo).order('updated_at', { ascending: false })
        : await query
              .in('status', ['open', 'in_progress'])
              .order('created_at', { ascending: false });
    if (error) return json({ error: error.message }, 500);
    if (!issues || issues.length === 0) {
        return json(weekly ? { sent: 0, resolved: 0 } : { sent: 0, waiting: 0 });
    }

    // Who is a platform admin, and who among them has no current household? Those
    // have no bell to receive the same summary in, so they get it by email.
    const { data: admins } = await service.from('platform_admins').select('user_id');
    const adminIds = (admins ?? []).map((admin) => admin.user_id);
    if (adminIds.length === 0) return json({ sent: 0 });

    const { data: people } = await service
        .from('people')
        .select('id, user_id, support_digest')
        .in('user_id', adminIds);
    const wanted = (people ?? []).filter((person) => person.support_digest !== false);
    const personIds = wanted.map((person) => person.id);
    const today = new Date().toISOString().slice(0, 10);
    const { data: memberships } = personIds.length
        ? await service
              .from('memberships')
              .select('person_id')
              .in('person_id', personIds)
              .lte('starts_on', today)
              .or(`ends_on.is.null,ends_on.gte.${today}`)
        : { data: [] as { person_id: string }[] };
    const housed = new Set((memberships ?? []).map((row) => row.person_id));
    const withoutHousehold = wanted.filter((person) => !housed.has(person.id));
    if (withoutHousehold.length === 0) return json({ sent: 0 });

    const key = Deno.env.get('RESEND_API_KEY');
    if (!key) return json({ sent: 0, skipped: true });

    const recipients: string[] = [];
    for (const person of withoutHousehold) {
        const { data } = await service.auth.admin.getUserById(person.user_id);
        const email = data?.user?.email;
        if (email) recipients.push(email);
    }
    if (recipients.length === 0) return json({ sent: 0 });

    const rows = (issues as SummaryIssue[]).slice(0, 20).map((issue) => {
        const when = weekly ? 'resolved' : issue.status.replace('_', ' ');
        return `- ${issue.title} (${when}, ${ageOf(weekly ? issue.updated_at : issue.created_at)})`;
    });
    const more = issues.length > rows.length ? `\n…and ${issues.length - rows.length} more.` : '';
    const count = issues.length;
    const appUrl = (Deno.env.get('APP_URL') ?? SUPABASE_URL).replace(/\/$/, '');
    const from = Deno.env.get('SUPPORT_EMAIL_FROM') ?? 'Veldrune Support <admin@veldruneapp.com>';
    const subject = weekly
        ? `Support: ${count} report${count === 1 ? '' : 's'} resolved this week`
        : `Support: ${count} report${count === 1 ? '' : 's'} waiting`;
    const opening = weekly
        ? `${count} support report${count === 1 ? ' was' : 's were'} resolved this week.\n\n`
        : `${count} support report${count === 1 ? ' is' : 's are'} waiting.\n\n`;

    const kind = weekly ? 'recap' : 'digest';
    const to = recipients.join(', ');
    try {
        const answer = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                from,
                to: recipients,
                subject,
                text: `${opening}${rows.join('\n')}${more}\n\nOpen the queue: ${appUrl}/admin/issues`,
            }),
        });
        const answerText = await answer.text();
        if (!answer.ok) {
            await service.rpc('support_note_email', {
                p_kind: kind,
                p_to: to,
                p_status: 'failed',
                p_detail: answerText.slice(0, 400),
                p_id: null,
            });
            return json({ sent: 0, error: answerText.slice(0, 300) }, 502);
        }
        let id: string | null = null;
        try {
            id = (JSON.parse(answerText) as { id?: string }).id ?? null;
        } catch {
            id = null;
        }
        await service.rpc('support_note_email', {
            p_kind: kind,
            p_to: to,
            p_status: 'sent',
            p_detail: subject,
            p_id: id,
        });
    } catch (err) {
        const message = err instanceof Error ? err.message : 'The mail service could not be reached.';
        await service.rpc('support_note_email', {
            p_kind: kind,
            p_to: to,
            p_status: 'failed',
            p_detail: message,
            p_id: null,
        });
        return json({ sent: 0, error: message }, 502);
    }

    return json({ sent: recipients.length, [weekly ? 'resolved' : 'waiting']: count });
});
