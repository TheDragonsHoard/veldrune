import { describe, expect, it } from 'vitest';
import {
    describeDays,
    describeSchedule,
    doseState,
    doseSummaryText,
    formatTime,
    inputTime,
    supplyNote,
    tallyDoses,
} from './medMath';

describe('formatTime', () => {
    it('reads database times as a clock', () => {
        expect(formatTime('08:00:00')).toBe('8:00 AM');
        expect(formatTime('00:30')).toBe('12:30 AM');
        expect(formatTime('12:05:00')).toBe('12:05 PM');
        expect(formatTime('21:45:00')).toBe('9:45 PM');
    });
    it('trims seconds for inputs', () => {
        expect(inputTime('07:30:00')).toBe('07:30');
    });
});

describe('describeDays and describeSchedule', () => {
    it('names common day sets', () => {
        expect(describeDays(null)).toBe('Every day');
        expect(describeDays([0, 1, 2, 3, 4, 5, 6])).toBe('Every day');
        expect(describeDays([5, 1, 2, 3, 4])).toBe('Weekdays');
        expect(describeDays([6, 0])).toBe('Weekends');
        expect(describeDays([5, 1, 3])).toBe('Mon, Wed, Fri');
    });
    it('puts times in order', () => {
        expect(describeSchedule(['20:00:00', '08:00:00'], null)).toBe('8:00 AM and 8:00 PM, every day');
        expect(describeSchedule(['08:00', '13:00', '20:00'], [1, 3])).toBe('8:00 AM, 1:00 PM and 8:00 PM, mon, wed');
        expect(describeSchedule([], null)).toBe('As needed');
    });
});

describe('doseState', () => {
    const now = new Date('2026-12-03T12:00:00Z');
    it('keeps what was marked', () => {
        expect(doseState('2026-12-03T08:00:00Z', 'taken', now)).toBe('taken');
        expect(doseState('2026-12-03T08:00:00Z', 'skipped', now)).toBe('skipped');
    });
    it('is due within an hour either side, late after, later before', () => {
        expect(doseState('2026-12-03T11:30:00Z', null, now)).toBe('due');
        expect(doseState('2026-12-03T12:45:00Z', null, now)).toBe('due');
        expect(doseState('2026-12-03T10:30:00Z', null, now)).toBe('late');
        expect(doseState('2026-12-03T15:00:00Z', null, now)).toBe('later');
    });
});

describe('tallyDoses and doseSummaryText', () => {
    it('counts each state', () => {
        expect(tallyDoses(['late', 'late', 'due', 'taken', 'skipped', 'later'])).toEqual({
            late: 2,
            due: 1,
            taken: 1,
            skipped: 1,
            later: 1,
        });
    });

    it('writes only the states that are there', () => {
        expect(doseSummaryText(tallyDoses(['late', 'late', 'taken']))).toBe('2 late · 1 taken');
        expect(doseSummaryText(tallyDoses([]))).toBe('');
    });
});

describe('supplyNote', () => {
    it('warns at or under the refill level', () => {
        expect(supplyNote(null, 5)).toBeNull();
        expect(supplyNote(10, 5)).toEqual({ text: '10 left', low: false });
        expect(supplyNote(5, 5)).toEqual({ text: '5 left, time to refill', low: true });
        expect(supplyNote(3, null)).toEqual({ text: '3 left', low: false });
    });
});
