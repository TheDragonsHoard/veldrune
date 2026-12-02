import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    coverageOf,
    describeSchedule,
    isMonthKey,
    monthKeyOf,
    monthLabel,
    monthSummary,
    myBalances,
    percentEvenly,
    shiftMonth,
    splitEvenly,
    type BudgetCharge,
} from './budgetMath';

function charge(over: Partial<BudgetCharge> = {}): BudgetCharge {
    return {
        id: 'c1',
        bill_id: 'b1',
        kind: 'bill',
        period: '2026-12',
        title: 'Rent',
        category: 'housing',
        amount_cents: 150000,
        due_on: '2026-12-01',
        shares: [],
        ...over,
    };
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T12:00:00-06:00'));
});
afterEach(() => vi.useRealTimers());

describe('months', () => {
    it('names and moves months, across years', () => {
        expect(monthKeyOf(new Date(2026, 11, 31, 23, 59))).toBe('2026-12');
        expect(shiftMonth('2026-12', 1)).toBe('2027-01');
        expect(shiftMonth('2026-01', -1)).toBe('2025-12');
        expect(shiftMonth('2026-03', -14)).toBe('2025-01');
        expect(monthLabel('2026-12')).toBe('December 2026');
    });

    it('only accepts real months from the address bar', () => {
        expect(isMonthKey('2026-12')).toBe(true);
        expect(isMonthKey('2026-13')).toBe(false);
        expect(isMonthKey('2026-1')).toBe(false);
        expect(isMonthKey(null)).toBe(false);
    });
});

describe('coverageOf', () => {
    it('is even and paid when shares and payments match the bill', () => {
        const c = coverageOf(charge({
            shares: [
                { person_id: 'a', share_cents: 90000, paid_cents: 150000 },
                { person_id: 'b', share_cents: 60000, paid_cents: 0 },
            ],
        }));
        expect(c).toMatchObject({ sharesTotal: 150000, paidTotal: 150000, split: 'even', splitGap: 0, payment: 'paid', overdue: false });
    });

    it('says when someone lowered their share and the bill is under-covered', () => {
        const c = coverageOf(charge({
            shares: [
                { person_id: 'a', share_cents: 90000, paid_cents: 0 },
                { person_id: 'b', share_cents: 50000, paid_cents: 0 },
            ],
        }));
        expect(c.split).toBe('under');
        expect(c.splitGap).toBe(10000);
    });

    it('says when shares add up to more than the bill', () => {
        const c = coverageOf(charge({ shares: [{ person_id: 'a', share_cents: 160000, paid_cents: 0 }] }));
        expect(c.split).toBe('over');
        expect(c.splitGap).toBe(10000);
    });

    it('is overdue only once the due date has passed without full payment', () => {
        expect(coverageOf(charge({ due_on: '2026-12-01' })).overdue).toBe(true);
        expect(coverageOf(charge({ due_on: '2026-12-02' })).overdue).toBe(false);
        expect(coverageOf(charge({ due_on: '2026-12-01', shares: [{ person_id: 'a', share_cents: 0, paid_cents: 150000 }] })).overdue).toBe(false);
        expect(coverageOf(charge({ shares: [{ person_id: 'a', share_cents: 0, paid_cents: 500 }] })).payment).toBe('part');
    });
});

describe('monthSummary', () => {
    it('totals the month and one person\'s part of it', () => {
        const summary = monthSummary(
            [
                charge({
                    shares: [
                        { person_id: 'a', share_cents: 90000, paid_cents: 150000 },
                        { person_id: 'b', share_cents: 60000, paid_cents: 0 },
                    ],
                }),
                charge({
                    id: 'c2',
                    title: 'Internet',
                    amount_cents: 8000,
                    due_on: '2026-12-15',
                    shares: [
                        { person_id: 'a', share_cents: 4000, paid_cents: 0 },
                        { person_id: 'b', share_cents: 4000, paid_cents: 0 },
                    ],
                }),
                // Overpaid: the household total counts the bill once
                charge({ id: 'c3', amount_cents: 1000, due_on: '2026-11-30', shares: [{ person_id: 'b', share_cents: 1000, paid_cents: 1200 }] }),
            ],
            'b',
        );
        expect(summary).toEqual({ total: 159000, paid: 151000, myShare: 65000, myPaid: 1200, overdue: 0 });
    });

    it('counts overdue charges', () => {
        expect(monthSummary([charge({ due_on: '2026-11-28' })], 'a').overdue).toBe(1);
    });
});

describe('splitting', () => {
    it('splits cents evenly, giving leftover cents to the first people', () => {
        expect([...splitEvenly(10000, ['a', 'b', 'c']).values()]).toEqual([3334, 3333, 3333]);
        expect([...splitEvenly(150000, ['a', 'b']).values()]).toEqual([75000, 75000]);
        expect(splitEvenly(500, []).size).toBe(0);
    });

    it('always adds up to the total', () => {
        for (const total of [1, 99, 100, 101, 12345]) {
            for (const people of [['a'], ['a', 'b'], ['a', 'b', 'c'], ['a', 'b', 'c', 'd', 'e', 'f', 'g']]) {
                const sum = [...splitEvenly(total, people).values()].reduce((s, v) => s + v, 0);
                expect(sum).toBe(total);
            }
        }
    });

    it('gives percentages that add up to exactly 100', () => {
        const thirds = [...percentEvenly(['a', 'b', 'c']).values()];
        expect(thirds).toEqual([33.34, 33.33, 33.33]);
        expect(Math.round(thirds.reduce((s, v) => s + v, 0) * 100)).toBe(10000);
    });
});

describe('describeSchedule', () => {
    it('reads naturally', () => {
        expect(describeSchedule({ frequency: 'monthly', due_day: 1, due_month: null, due_on: null })).toBe('Monthly, on the 1st');
        expect(describeSchedule({ frequency: 'monthly', due_day: 22, due_month: null, due_on: null })).toBe('Monthly, on the 22nd');
        expect(describeSchedule({ frequency: 'monthly', due_day: 13, due_month: null, due_on: null })).toBe('Monthly, on the 13th');
        expect(describeSchedule({ frequency: 'yearly', due_day: 15, due_month: 3, due_on: null })).toBe('Every year, March 15');
        expect(describeSchedule({ frequency: 'once', due_day: null, due_month: null, due_on: '2026-12-20' })).toBe('One-off, Dec 20, 2026');
    });
});

describe('myBalances', () => {
    const owes = [
        { from: 'b', to: 'a', amount: 33574 },
        { from: 'c', to: 'a', amount: 1200 },
        { from: 'c', to: 'b', amount: 500 },
    ];

    it('lists what others owe you, largest first', () => {
        expect(myBalances(owes, 'a')).toEqual([
            { direction: 'owed', other: 'b', amount: 33574 },
            { direction: 'owed', other: 'c', amount: 1200 },
        ]);
    });

    it('mixes what you owe and are owed', () => {
        expect(myBalances(owes, 'b')).toEqual([
            { direction: 'owe', other: 'a', amount: 33574 },
            { direction: 'owed', other: 'c', amount: 500 },
        ]);
    });

    it('is empty when you are even, or nobody is signed in', () => {
        expect(myBalances(owes, 'd')).toEqual([]);
        expect(myBalances(owes, null)).toEqual([]);
        expect(myBalances([{ from: 'a', to: 'b', amount: 0 }], 'a')).toEqual([]);
    });
});
