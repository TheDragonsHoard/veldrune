import { describe, expect, it } from 'vitest';
import { HOME_SUGGESTIONS } from './homeLibrary';
import {
    addMonths,
    daysBetween,
    describeEvery,
    dueLabel,
    dueState,
    firstDue,
    HOME_CATEGORIES,
    nextDueAfter,
    sortJobs,
    yearlyCost,
} from './homeMath';

describe('dates', () => {
    it('adds months like Postgres, keeping to the month end', () => {
        expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
        expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
        expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    });

    it('counts days across a month and a year', () => {
        expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
        expect(daysBetween('2026-12-04', '2026-12-01')).toBe(-3);
    });
});

describe('the next due date', () => {
    it('counts from the day it was done for jobs like filters', () => {
        expect(nextDueAfter({ every_months: 3, repeat_from: 'done', next_due: '2026-12-01' }, '2026-12-10')).toBe('2027-03-10');
    });

    it('keeps calendar jobs on their own dates, from the same anchor', () => {
        const gutters = { every_months: 6, repeat_from: 'schedule' as const, next_due: '2026-01-31' };
        // Done late: the next one is still the next date on its calendar
        expect(nextDueAfter(gutters, '2026-12-04')).toBe('2027-01-31');
        // Done early: still the next date after the one it was due
        expect(nextDueAfter(gutters, '2026-01-10')).toBe('2026-07-31');
    });
});

describe('where a job stands', () => {
    it('says overdue, due within its lead time, soon, or later', () => {
        expect(dueState('2026-12-01', '2026-12-04', 3)).toBe('overdue');
        expect(dueState('2026-12-06', '2026-12-04', 3)).toBe('due');
        expect(dueState('2026-12-20', '2026-12-04', 3)).toBe('soon');
        expect(dueState('2027-03-01', '2026-12-04', 3)).toBe('later');
        expect(dueState('2026-12-01', '2026-12-04', 3, false)).toBe('paused');
    });

    it('reads naturally', () => {
        expect(dueLabel('2026-12-04', '2026-12-04')).toBe('Due today');
        expect(dueLabel('2026-12-05', '2026-12-04')).toBe('Due tomorrow');
        expect(dueLabel('2026-12-01', '2026-12-04')).toBe('Overdue by 3 days');
        expect(dueLabel('2026-12-10', '2026-12-04')).toBe('Due in 6 days');
        expect(dueLabel('2027-03-01', '2026-12-04')).toBe('Due Mar 1, 2027');
        expect(describeEvery(1)).toBe('Every month');
        expect(describeEvery(6)).toBe('Twice a year');
        expect(describeEvery(24)).toBe('Every 2 years');
        expect(describeEvery(4)).toBe('Every 4 months');
    });

    it('lists overdue first, then by date, paused last', () => {
        const jobs = [
            { title: 'Later', next_due: '2027-04-01', lead_days: 3, active: true },
            { title: 'Paused', next_due: '2026-11-01', lead_days: 3, active: false },
            { title: 'Overdue', next_due: '2026-11-20', lead_days: 3, active: true },
            { title: 'Soon', next_due: '2026-12-15', lead_days: 3, active: true },
        ];
        expect(sortJobs(jobs, '2026-12-04').map((j) => j.title)).toEqual(['Overdue', 'Soon', 'Later', 'Paused']);
    });

    it('works out a yearly cost', () => {
        expect(yearlyCost(1299, 3)).toBe(5196);
        expect(yearlyCost(null, 3)).toBeNull();
    });
});

describe('suggestions', () => {
    it('start in their usual month, or a week out', () => {
        expect(firstDue(4, '2026-12-04')).toBe('2027-04-01');
        expect(firstDue(12, '2026-12-01')).toBe('2026-12-01');
        expect(firstDue(undefined, '2026-12-04')).toBe('2026-12-11');
    });

    it('have unique keys, known categories, and fit the database checks', () => {
        const keys = HOME_SUGGESTIONS.map((s) => s.key);
        expect(new Set(keys).size).toBe(keys.length);
        for (const s of HOME_SUGGESTIONS) {
            expect(HOME_CATEGORIES).toContain(s.category);
            expect(s.title.length).toBeLessThanOrEqual(120);
            expect(s.notes.length).toBeLessThanOrEqual(500);
            expect(s.every).toBeGreaterThanOrEqual(1);
            expect(s.every).toBeLessThanOrEqual(120);
            if (s.repeat === 'schedule') expect(s.month).toBeGreaterThanOrEqual(1);
        }
    });
});
