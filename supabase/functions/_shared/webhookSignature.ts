/*
  Resend's webhook signature, kept pure so it can be tested without Deno
  (webhookSignature.test.ts, Dec 8, 2026).

  Resend signs through Svix: the signed content is "<id>.<timestamp>.<body>",
  the key is the base64 secret after "whsec_", and the answer is HMAC-SHA256 in
  base64, sent as "v1,<signature>" in the space-separated svix-signature
  header. A timestamp more than five minutes away is refused, so an old request
  cannot be replayed.
*/

export const TOLERANCE_SECONDS = 300;

export function decodeBase64(value: string): ArrayBuffer {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer as ArrayBuffer;
}

export function encodeBase64(bytes: ArrayBuffer): string {
    let binary = '';
    for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
    return btoa(binary);
}

/** Constant-time-ish comparison, enough for a signature check. */
export function sameSignature(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

export interface SvixHeaders {
    id: string | null;
    timestamp: string | null;
    signature: string | null;
}

export async function verifySvixSignature(
    raw: string,
    headers: SvixHeaders,
    secret: string,
    nowMs = Date.now(),
): Promise<boolean> {
    const { id, timestamp, signature } = headers;
    if (!id || !timestamp || !signature) return false;

    const seconds = Number(timestamp);
    if (!Number.isFinite(seconds) || Math.abs(nowMs / 1000 - seconds) > TOLERANCE_SECONDS) return false;

    const key = await crypto.subtle.importKey(
        'raw',
        decodeBase64(secret.replace(/^whsec_/, '')),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
    );
    const expected = encodeBase64(
        await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${timestamp}.${raw}`)),
    );

    return signature
        .split(' ')
        .map((part) => part.split(','))
        .some(([version, value]) => version === 'v1' && value !== undefined && sameSignature(value, expected));
}

/** The thread only shows delivered and failed; opens and clicks are ignored. */
export function deliveryForEvent(type: string | undefined): 'delivered' | 'failed' | null {
    if (type === 'email.delivered') return 'delivered';
    if (type === 'email.bounced' || type === 'email.complained' || type === 'email.failed') return 'failed';
    return null;
}
