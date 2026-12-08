import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { deliveryForEvent, verifySvixSignature } from './webhookSignature';

/*
  A known HMAC, so the check is proved against an answer computed outside the
  function under test (node:crypto here), not against its own helper.
*/

const KEY_TEXT = 'veldrune-test-webhook-key';
const SECRET = `whsec_${Buffer.from(KEY_TEXT).toString('base64')}`;
const ID = 'msg_2kTestWebhook';
const TIMESTAMP = '1765228800'; // 2026-12-08T20:00:00Z, fixed for the test
const NOW = Number(TIMESTAMP) * 1000;
const BODY = '{"type":"email.delivered","data":{"email_id":"em_123"}}';

function sign(timestamp: string, body: string, keyText = KEY_TEXT): string {
    return createHmac('sha256', Buffer.from(keyText)).update(`${ID}.${timestamp}.${body}`).digest('base64');
}

describe('Resend webhook signature', () => {
    it('accepts the known signature', async () => {
        const signature = sign(TIMESTAMP, BODY);
        const ok = await verifySvixSignature(
            BODY,
            { id: ID, timestamp: TIMESTAMP, signature: `v1,${signature}` },
            SECRET,
            NOW,
        );
        expect(ok).toBe(true);
    });

    it('accepts one of several signatures, as Svix sends during a key roll', async () => {
        const good = sign(TIMESTAMP, BODY);
        const ok = await verifySvixSignature(
            BODY,
            { id: ID, timestamp: TIMESTAMP, signature: `v1,bm90LXRoZS1zaWduYXR1cmU= v1,${good}` },
            SECRET,
            NOW,
        );
        expect(ok).toBe(true);
    });

    it('refuses a body that changed after signing', async () => {
        const signature = sign(TIMESTAMP, BODY);
        const ok = await verifySvixSignature(
            BODY.replace('em_123', 'em_999'),
            { id: ID, timestamp: TIMESTAMP, signature: `v1,${signature}` },
            SECRET,
            NOW,
        );
        expect(ok).toBe(false);
    });

    it('refuses another key', async () => {
        const signature = sign(TIMESTAMP, BODY, 'someone-elses-key');
        const ok = await verifySvixSignature(
            BODY,
            { id: ID, timestamp: TIMESTAMP, signature: `v1,${signature}` },
            SECRET,
            NOW,
        );
        expect(ok).toBe(false);
    });

    it('refuses a replay older than five minutes', async () => {
        const signature = sign(TIMESTAMP, BODY);
        const ok = await verifySvixSignature(
            BODY,
            { id: ID, timestamp: TIMESTAMP, signature: `v1,${signature}` },
            SECRET,
            NOW + 301_000,
        );
        expect(ok).toBe(false);
    });

    it('refuses a missing header and a non-v1 signature', async () => {
        const signature = sign(TIMESTAMP, BODY);
        expect(await verifySvixSignature(BODY, { id: null, timestamp: TIMESTAMP, signature: `v1,${signature}` }, SECRET, NOW)).toBe(false);
        expect(await verifySvixSignature(BODY, { id: ID, timestamp: null, signature: `v1,${signature}` }, SECRET, NOW)).toBe(false);
        expect(await verifySvixSignature(BODY, { id: ID, timestamp: TIMESTAMP, signature: null }, SECRET, NOW)).toBe(false);
        expect(await verifySvixSignature(BODY, { id: ID, timestamp: TIMESTAMP, signature: `v2,${signature}` }, SECRET, NOW)).toBe(false);
        expect(await verifySvixSignature(BODY, { id: ID, timestamp: 'not-a-time', signature: `v1,${signature}` }, SECRET, NOW)).toBe(false);
    });

    it('maps only the states the thread shows', () => {
        expect(deliveryForEvent('email.delivered')).toBe('delivered');
        expect(deliveryForEvent('email.bounced')).toBe('failed');
        expect(deliveryForEvent('email.complained')).toBe('failed');
        expect(deliveryForEvent('email.failed')).toBe('failed');
        expect(deliveryForEvent('email.opened')).toBeNull();
        expect(deliveryForEvent('email.clicked')).toBeNull();
        expect(deliveryForEvent(undefined)).toBeNull();
    });
});
