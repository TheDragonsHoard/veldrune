/*
  send-push: delivers one notification to the phones of the person it's for.

  Called only by the database (the notifications_send_push trigger in
  push_phase34.sql, through pg_net), never by the app. Deployed with
  --no-verify-jwt; instead every call must carry the x-push-secret header,
  matching the PUSH_HOOK_SECRET secret (the database keeps its copy in Vault).

  Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_HOOK_SECRET. Push services
  also want a contact (an https: or mailto: URL): VAPID_SUBJECT if set, else
  APP_URL when it is https, else the project's own Supabase address.
  SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
*/
import { createClient } from 'npm:@supabase/supabase-js@2';
import { sendPush, type VapidKeys } from '../_shared/webPush.ts';

/** Push services cap messages at about 4 KB; previews are kept well under. */
const MAX_BODY = 300;

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Compares secrets without leaking how much of them matched. */
function sameSecret(a: string, b: string): boolean {
    const x = new TextEncoder().encode(a);
    const y = new TextEncoder().encode(b);
    let diff = x.length ^ y.length;
    for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
    return diff === 0;
}

interface NotificationRow {
    id: string;
    person_id: string;
    household_id: string | null;
    kind: string;
    title: string;
    body: string | null;
    conversation_id: string | null;
    recipe_id: string | null;
    read_at: string | null;
}

function contactUrl(): string {
    const candidates = [Deno.env.get('VAPID_SUBJECT'), Deno.env.get('APP_URL'), Deno.env.get('SUPABASE_URL')];
    return candidates.find((c) => c && /^(https:|mailto:)/.test(c)) ?? '';
}

/** Where tapping it goes: the same places as the bell (notificationsApi.ts notificationLink). */
function linkFor(n: NotificationRow): string {
    if (n.conversation_id) return `/messages/${n.conversation_id}`;
    if (n.recipe_id && n.household_id) return `/h/${n.household_id}/kitchen/${n.recipe_id}`;
    if (n.kind === 'budget_due' && n.household_id) return `/h/${n.household_id}/budget`;
    if (n.kind === 'chores_done' && n.household_id) return `/h/${n.household_id}/chores`;
    if (n.kind === 'pet_care' && n.household_id) return `/h/${n.household_id}/pets`;
    if (n.kind === 'deals' && n.household_id) return `/h/${n.household_id}/shopping?tab=deals`;
    if (n.kind === 'weekly_digest' && n.household_id) return `/h/${n.household_id}`;
    if ((n.kind === 'plant_care' || n.kind === 'garden_plant') && n.household_id) return `/h/${n.household_id}/plants`;
    if (n.kind.startsWith('garden_') && n.household_id) return `/h/${n.household_id}/garden`;
    if (n.kind.startsWith('reward_') && n.household_id) return `/h/${n.household_id}/chores?tab=allowance`;
    if (n.kind === 'home_due' && n.household_id) return `/h/${n.household_id}/chores?tab=home`;
    if (n.kind.startsWith('med_') && n.household_id) return `/h/${n.household_id}/meds`;
    if (n.kind === 'health_appointment' && n.household_id) return `/h/${n.household_id}/health?tab=journal`;
    return n.household_id ? `/h/${n.household_id}` : '/app';
}

Deno.serve(async (req) => {
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

    const hookSecret = Deno.env.get('PUSH_HOOK_SECRET');
    if (!hookSecret || !sameSecret(req.headers.get('x-push-secret') ?? '', hookSecret)) {
        return json({ error: 'Not allowed' }, 401);
    }

    const vapid: VapidKeys = {
        publicKey: Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
        privateKey: Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
        subject: contactUrl(),
    };
    if (!vapid.publicKey || !vapid.privateKey || !/^(https:|mailto:)/.test(vapid.subject)) {
        return json({ error: 'Push keys are not set' }, 500);
    }

    let notificationId: unknown;
    try {
        ({ notification_id: notificationId } = await req.json());
    } catch {
        return json({ error: 'Bad request' }, 400);
    }
    if (typeof notificationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(notificationId)) {
        return json({ error: 'Bad request' }, 400);
    }

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false },
    });

    const { data: notification, error } = await admin
        .from('notifications')
        .select('id, person_id, household_id, kind, title, body, conversation_id, recipe_id, read_at')
        .eq('id', notificationId)
        .maybeSingle<NotificationRow>();
    if (error) return json({ error: error.message }, 500);
    // Gone, or already seen in the app: nothing to send
    if (!notification || notification.read_at) return json({ sent: 0 });

    const { data: phones, error: phonesError } = await admin
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth')
        .eq('person_id', notification.person_id);
    if (phonesError) return json({ error: phonesError.message }, 500);
    if (!phones?.length) return json({ sent: 0 });

    const body = notification.body ?? '';
    const payload = {
        title: notification.title,
        body: body.length > MAX_BODY ? `${body.slice(0, MAX_BODY - 1)}…` : body,
        url: linkFor(notification),
        // One notification on the phone per bell item: more messages replace it
        tag: notification.id,
    };
    // Push services allow topics of up to 32 URL-safe characters
    const topic = notification.id.replace(/-/g, '');

    const results = await Promise.allSettled(
        phones.map((p) => sendPush({ endpoint: p.endpoint, p256dh: p.p256dh, auth: p.auth }, payload, vapid, { topic })),
    );

    const gone: string[] = [];
    const delivered: string[] = [];
    results.forEach((r, i) => {
        if (r.status !== 'fulfilled') return;
        if (r.value.gone) gone.push(phones[i].id);
        else if (r.value.status >= 200 && r.value.status < 300) delivered.push(phones[i].id);
    });

    // Phones that unsubscribed or expired are forgotten
    if (gone.length) await admin.from('push_subscriptions').delete().in('id', gone);
    if (delivered.length) {
        await admin.from('push_subscriptions').update({ last_sent_at: new Date().toISOString() }).in('id', delivered);
    }

    return json({ sent: delivered.length, removed: gone.length, failed: phones.length - delivered.length - gone.length });
});
