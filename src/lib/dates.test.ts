import { describe, expect, it } from 'vitest';
import {
    addDays,
    dayFromIso,
    formatMonthDay,
    formatMonthDayYear,
    localDay,
    localMonth,
    weekStart,
    weekdayOf,
} from './dates';

describe('localDay', () => {
    it('keeps a late evening on the same local day (UTC would roll over)', () => {
        const evening = new Date(2026, 11, 4, 23, 30);
        expect(localDay(evening)).toBe('2026-12-04');
        // Proof the bug this replaces: in Central time UTC is already tomorrow
        expect(evening.toISOString().slice(0, 10)).not.toBe('2026-12-04');
    });

    it('pads month and day', () => {
        expect(localDay(new Date(2026, 0, 5))).toBe('2026-01-05');
        expect(localMonth(new Date(2026, 0, 5))).toBe('2026-01');
    });
});

describe('dayFromIso', () => {
    it('reads a day as local midnight, ignoring a time', () => {
        const date = dayFromIso('2026-03-09T18:00:00Z');
        expect(date?.getFullYear()).toBe(2026);
        expect(date?.getMonth()).toBe(2);
        expect(date?.getDate()).toBe(9);
        expect(date?.getHours()).toBe(0);
    });

    it('returns null for something that is not a day', () => {
        expect(dayFromIso('')).toBeNull();
        expect(dayFromIso('soon')).toBeNull();
    });
});

describe('weeks', () => {
    it('starts a week on Sunday, across a month and a year', () => {
        expect(weekStart('2026-12-09')).toBe('2026-12-06');
        expect(weekStart('2026-12-06')).toBe('2026-12-06');
        expect(weekStart('2027-01-01')).toBe('2026-12-27');
    });

    it('reads the weekday, Sunday being 0', () => {
        expect(weekdayOf('2026-12-06')).toBe(0);
        expect(weekdayOf('2026-12-09')).toBe(3);
    });

    it('shifts by whole days without drifting on a daylight-saving change', () => {
        expect(addDays('2026-03-07', 1)).toBe('2026-03-08');
        expect(addDays('2026-11-01', -1)).toBe('2026-10-31');
    });
});

describe('display', () => {
    it('writes a day with and without the year', () => {
        expect(formatMonthDay('2026-03-09')).toBe('Mar 9');
        expect(formatMonthDayYear('2026-03-09')).toBe('Mar 9, 2026');
        // A timestamp uses its own day, not UTC's
        expect(formatMonthDayYear('2026-03-09T23:30:00-06:00')).toBe('Mar 9, 2026');
    });

    it('writes nothing rather than "Invalid Date"', () => {
        expect(formatMonthDay('')).toBe('');
        expect(formatMonthDayYear('not a day')).toBe('');
    });
});
