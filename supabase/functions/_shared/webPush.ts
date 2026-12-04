/*
  Web Push, written on the standard Web Crypto API with no libraries, so nothing
  outside this file can change under us at deploy time.

  - The message is encrypted for the one phone it's going to (RFC 8291, aes128gcm),
    so the browser's push service (Google, Apple or Mozilla) carries it without
    being able to read it.
  - Each request is signed with Veldrune's VAPID key (RFC 8292), so push services
    know it comes from us. The private key lives only in the function's secrets.

  Used by send-push. No Deno-only APIs, so it can be tested with Node too.
*/

export interface PushSubscriptionKeys {
    endpoint: string;
    /** The phone's public key, base64url. */
    p256dh: string;
    /** The phone's auth secret, base64url. */
    auth: string;
}

export interface VapidKeys {
    /** Uncompressed P-256 public key (65 bytes), base64url. */
    publicKey: string;
    /** The private scalar d (32 bytes), base64url. */
    privateKey: string;
    /** A contact for push services: an https: or mailto: URL. */
    subject: string;
}

export interface PushResult {
    status: number;
    /** The phone has unsubscribed or the subscription expired: forget it. */
    gone: boolean;
}

const encoder = new TextEncoder();

/** Bytes backed by a plain ArrayBuffer, which is what Web Crypto and fetch accept. */
type Bytes = Uint8Array<ArrayBuffer>;

export function base64UrlDecode(text: string): Bytes {
    const base64 = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

export function base64UrlEncode(bytes: Uint8Array): string {
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concat(...parts: Uint8Array[]): Bytes {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, length: number): Promise<Bytes> {
    const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8);
    return new Uint8Array(bits);
}

/** Encrypts a payload for one subscription: the aes128gcm body of RFC 8291. */
export async function encryptPayload(sub: PushSubscriptionKeys, payload: Uint8Array): Promise<Bytes> {
    const uaPublic = base64UrlDecode(sub.p256dh);
    const authSecret = base64UrlDecode(sub.auth);

    // A fresh key pair for this one message
    const local = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
    const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));

    const keyInfo = concat(encoder.encode('WebPush: info\0'), uaPublic, asPublic);
    const ikm = await hkdf(authSecret, shared, keyInfo, 32);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const cek = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
    const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12);

    // One record: the payload, then 0x02 to mark it as the last
    const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
    const cipher = new Uint8Array(
        await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, concat(payload, new Uint8Array([2]))),
    );

    const recordSize = new Uint8Array([0, 0, 16, 0]); // 4096
    return concat(salt, recordSize, new Uint8Array([asPublic.length]), asPublic, cipher);
}

/** The signed VAPID token for one push service (its origin is the audience). */
export async function vapidAuthorization(endpoint: string, vapid: VapidKeys, now = Date.now()): Promise<string> {
    const publicRaw = base64UrlDecode(vapid.publicKey);
    const key = await crypto.subtle.importKey(
        'jwk',
        {
            kty: 'EC',
            crv: 'P-256',
            d: vapid.privateKey,
            x: base64UrlEncode(publicRaw.slice(1, 33)),
            y: base64UrlEncode(publicRaw.slice(33, 65)),
            ext: true,
        },
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['sign'],
    );
    const header = base64UrlEncode(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
    const claims = base64UrlEncode(
        encoder.encode(
            JSON.stringify({
                aud: new URL(endpoint).origin,
                exp: Math.floor(now / 1000) + 12 * 60 * 60,
                sub: vapid.subject,
            }),
        ),
    );
    const unsigned = `${header}.${claims}`;
    const signature = new Uint8Array(
        await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(unsigned)),
    );
    return `vapid t=${unsigned}.${base64UrlEncode(signature)}, k=${vapid.publicKey}`;
}

/** Sends one message to one phone. */
export async function sendPush(
    sub: PushSubscriptionKeys,
    payload: unknown,
    vapid: VapidKeys,
    options: { ttlSeconds?: number; topic?: string } = {},
): Promise<PushResult> {
    const body = await encryptPayload(sub, encoder.encode(JSON.stringify(payload)));
    const headers: Record<string, string> = {
        Authorization: await vapidAuthorization(sub.endpoint, vapid),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(options.ttlSeconds ?? 24 * 60 * 60),
        Urgency: 'normal',
    };
    // A newer message with the same topic replaces one still waiting to be delivered
    if (options.topic) headers.Topic = options.topic;

    const response = await fetch(sub.endpoint, { method: 'POST', headers, body });
    await response.body?.cancel();
    return { status: response.status, gone: response.status === 404 || response.status === 410 };
}
