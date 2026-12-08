/*
  resend-webhook: Resend's delivery reports, so a support reply can say
  "Delivered" rather than only "Sent" (admin_accounts_phase14, Dec 8, 2026).

  Deployed without JWT verification (Resend has no Supabase sign-in). Every
  request is checked with Resend's Svix signature and the secret
  RESEND_WEBHOOK_SECRET; unsigned or stale requests change nothing.

  POST body: { type: 'email.delivered' | 'email.bounced' | ..., data: { email_id } }
  The reply's issue_events.delivery_id is the id Resend answered when the mail
  was sent. Nothing here reads a person, a message or a report.
*/
import { serve } from '../_shared/serve.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { json } from '../_shared/http.ts';
import { deliveryForEvent, verifySvixSignature } from '../_shared/webhookSignature.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

serve('resend-webhook', async (request) => {
    if (request.method !== 'POST') return json({ error: 'POST only' }, 405);

    const secret = Deno.env.get('RESEND_WEBHOOK_SECRET') ?? '';
    if (!secret) return json({ error: 'The webhook secret is not set.' }, 503);

    const raw = await request.text();
    const valid = await verifySvixSignature(
        raw,
        {
            id: request.headers.get('svix-id'),
            timestamp: request.headers.get('svix-timestamp'),
            signature: request.headers.get('svix-signature'),
        },
        secret,
    );
    if (!valid) return json({ error: 'Bad signature' }, 401);

    let event: { type?: string; data?: { email_id?: string } };
    try {
        event = JSON.parse(raw);
    } catch {
        return json({ error: 'Expected JSON' }, 400);
    }

    const emailId = event.data?.email_id;
    if (!emailId) return json({ ok: true, ignored: true });

    const delivery = deliveryForEvent(event.type);

    // Only the states the thread shows are stored; opens and clicks are ignored.
    if (!delivery) return json({ ok: true, ignored: true });

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
    const { error } = await admin
        .from('issue_events')
        .update({
            delivery,
            delivery_at: new Date().toISOString(),
            delivery_error: delivery === 'failed' ? `Resend reported ${event.type}.` : null,
        })
        .eq('delivery_id', emailId);

    if (error) return json({ error: error.message }, 500);
    return json({ ok: true });
});
