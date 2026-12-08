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

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

function decodeBase64(value: string): ArrayBuffer {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer as ArrayBuffer;
}

function encodeBase64(bytes: ArrayBuffer): string {
    let binary = '';
    for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
    return btoa(binary);
}

/** Constant-time-ish comparison, enough for a signature check. */
function sameSignature(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

async function verified(raw: string, headers: Headers, secret: string): Promise<boolean> {
    const id = headers.get('svix-id');
    const timestamp = headers.get('svix-timestamp');
    const signatures = headers.get('svix-signature');
    if (!id || !timestamp || !signatures) return false;

    // Five minutes of tolerance, so a replay from long ago is refused.
    const seconds = Number(timestamp);
    if (!Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300) return false;

    const keyBytes = decodeBase64(secret.replace(/^whsec_/, ''));
    const key = await crypto.subtle.importKey(
        'raw',
        keyBytes,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
    );
    const expected = encodeBase64(
        await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${timestamp}.${raw}`)),
    );

    return signatures
        .split(' ')
        .map((part) => part.split(','))
        .some(([version, signature]) => version === 'v1' && signature !== undefined && sameSignature(signature, expected));
}

serve('resend-webhook', async (request) => {
    if (request.method !== 'POST') return json({ error: 'POST only' }, 405);

    const secret = Deno.env.get('RESEND_WEBHOOK_SECRET') ?? '';
    if (!secret) return json({ error: 'The webhook secret is not set.' }, 503);

    const raw = await request.text();
    if (!(await verified(raw, request.headers, secret))) return json({ error: 'Bad signature' }, 401);

    let event: { type?: string; data?: { email_id?: string } };
    try {
        event = JSON.parse(raw);
    } catch {
        return json({ error: 'Expected JSON' }, 400);
    }

    const emailId = event.data?.email_id;
    if (!emailId) return json({ ok: true, ignored: true });

    const delivery =
        event.type === 'email.delivered'
            ? 'delivered'
            : event.type === 'email.bounced' || event.type === 'email.complained' || event.type === 'email.failed'
              ? 'failed'
              : null;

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
