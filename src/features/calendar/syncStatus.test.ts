import { describe, expect, it } from 'vitest';
import { BEHIND_AFTER_DAYS, syncAge } from './syncStatus';

// Vitest runs in America/Chicago (vitest.config.ts), so 14:00Z reads as 8:00 AM.
const now = new Date('2026-12-11T15:00:00Z');

describe('syncAge', () => {
    it('says so when the connection has never synced, and counts that as a fault', () => {
        expect(syncAge(null, now)).toEqual({
            text: 'It has not synced yet.',
            ago: 'never',
            days: null,
            behind: true,
        });
    });

    it('ignores a date it cannot read', () => {
        expect(syncAge('not a moment', now)).toEqual({
            text: 'It has not synced yet.',
            ago: 'never',
            days: null,
            behind: true,
        });
    });

    it("names the last sync in the reader's clock", () => {
        const age = syncAge('2026-12-11T14:00:00Z', now);
        expect(age.text).toBe('Last synced Dec 11, 8:00 AM.');
        expect(age.ago).toBe('today');
        expect(age.days).toBe(0);
        expect(age.behind).toBe(false);
    });

    it('counts whole days', () => {
        expect(syncAge('2026-12-06T15:00:00Z', now)).toMatchObject({ ago: '5 days ago', days: 5 });
        expect(syncAge('2026-12-10T15:00:00Z', now)).toMatchObject({ days: 1, behind: false });
    });

    it('says yesterday for one day', () => {
        expect(syncAge('2026-12-10T15:00:00Z', now).ago).toBe('yesterday');
    });

    it('calls a silence a fault at three days, not before', () => {
        expect(BEHIND_AFTER_DAYS).toBe(3);
        expect(syncAge('2026-12-09T15:00:00Z', now)).toMatchObject({ days: 2, behind: false });
        expect(syncAge('2026-12-08T15:00:00Z', now)).toMatchObject({
            days: BEHIND_AFTER_DAYS,
            behind: true,
        });
    });

    it('reads a long silence as the same fault, with no seven-day expiry left to blame', () => {
        // The consent screen is published, so production tokens do not expire on a
        // clock: ten days without a sync is a broken connection, nothing more.
        expect(syncAge('2026-12-01T15:00:00Z', now)).toEqual({
            text: 'Last synced Dec 1, 9:00 AM.',
            ago: '10 days ago',
            days: 10,
            behind: true,
        });
        expect(syncAge('2026-12-04T15:00:00Z', now)).toMatchObject({ days: 7, behind: true });
    });

    it('treats a device clock running behind as no time at all', () => {
        expect(syncAge('2026-12-11T16:00:00Z', now)).toMatchObject({ days: 0, behind: false });
    });
});
