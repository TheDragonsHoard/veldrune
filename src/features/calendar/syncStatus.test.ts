import { describe, expect, it } from 'vitest';
import { BEHIND_AFTER_DAYS, RECONNECT_AFTER_DAYS, syncAge, TESTING_RECONNECT_DAYS } from './syncStatus';

// Vitest runs in America/Chicago (vitest.config.ts), so 14:00Z reads as 8:00 AM.
const now = new Date('2026-12-11T15:00:00Z');

describe('syncAge', () => {
    it('says so when the connection has never synced, and counts that as a fault', () => {
        expect(syncAge(null, now)).toEqual({
            text: 'It has not synced yet.',
            ago: 'never',
            days: null,
            stale: false,
            behind: true,
        });
    });

    it('ignores a date it cannot read', () => {
        expect(syncAge('not a moment', now)).toEqual({
            text: 'It has not synced yet.',
            ago: 'never',
            days: null,
            stale: false,
            behind: true,
        });
    });

    it("names the last sync in the reader's clock", () => {
        const age = syncAge('2026-12-11T14:00:00Z', now);
        expect(age.text).toBe('Last synced Dec 11, 8:00 AM.');
        expect(age.ago).toBe('today');
        expect(age.days).toBe(0);
        expect(age.stale).toBe(false);
    });

    it('counts whole days, and calls a long silence a fault before Google does', () => {
        expect(syncAge('2026-12-06T15:00:00Z', now)).toMatchObject({
            ago: '5 days ago',
            days: 5,
            stale: false,
            behind: true,
        });
        expect(syncAge('2026-12-10T15:00:00Z', now)).toMatchObject({ days: 1, behind: false });
        expect(syncAge('2026-12-08T15:00:00Z', now)).toMatchObject({ days: BEHIND_AFTER_DAYS, behind: true });
    });

    it('says yesterday for one day', () => {
        expect(syncAge('2026-12-10T15:00:00Z', now).ago).toBe('yesterday');
    });

    it('stays quiet about the testing expiry until the seventh day', () => {
        expect(syncAge('2026-12-05T15:00:00Z', now, true)).toMatchObject({ days: 6, stale: false, behind: true });
    });

    it('warns on the seventh day for a testing app, which is no longer the rule', () => {
        // The consent screen is published (GOOGLE_TESTING_MODE is false), so this
        // reading only applies if the app is ever put back into Testing.
        expect(TESTING_RECONNECT_DAYS).toBe(7);
        expect(RECONNECT_AFTER_DAYS).toBeNull();
        expect(syncAge('2026-12-04T15:00:00Z', now, true)).toMatchObject({
            days: 7,
            stale: true,
        });
    });

    it('never blames the seven-day rule now that the app is in production', () => {
        // Production tokens do not expire on a clock, so a long silence is still
        // a fault, but not the testing expiry. These are the default reading.
        expect(syncAge('2026-12-01T15:00:00Z', now)).toMatchObject({
            days: 10,
            stale: false,
            behind: true,
        });
        expect(syncAge('2026-12-04T15:00:00Z', now)).toMatchObject({ days: 7, stale: false });
    });

    it('stays stale after that, in testing mode', () => {
        expect(syncAge('2026-12-01T15:00:00Z', now, true)).toMatchObject({ days: 10, stale: true });
    });

    it('treats a device clock running behind as no time at all', () => {
        expect(syncAge('2026-12-11T16:00:00Z', now)).toMatchObject({ days: 0, stale: false, behind: false });
    });
});
