/*
  Signed state for the Google OAuth round trip. The state carries the
  person's id, the household they host, and an expiry, signed with
  STATE_SECRET so it can't be forged.
*/

const encoder = new TextEncoder();

export interface StatePayload {
    personId: string;
    householdId: string;
    exp: number;
}

function toBase64Url(bytes: Uint8Array): string {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
    return crypto.subtle.importKey(
        'raw',
        encoder.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign', 'verify'],
    );
}

export async function signState(payload: StatePayload, secret: string): Promise<string> {
    const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
    const key = await hmacKey(secret);
    const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
    return `${body}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function verifyState(state: string, secret: string): Promise<StatePayload> {
    const [body, signature] = state.split('.');
    if (!body || !signature) throw new Error('Invalid connection state.');

    const key = await hmacKey(secret);
    const valid = await crypto.subtle.verify(
        'HMAC',
        key,
        fromBase64Url(signature),
        encoder.encode(body),
    );
    if (!valid) throw new Error('Connection state failed verification.');

    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as StatePayload;
    if (Date.now() > payload.exp) throw new Error('The connection link expired. Please try again.');

    return payload;
}
