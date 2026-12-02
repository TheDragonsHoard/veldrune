import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { latestPerItem, monthKey, monthTotals, netOf, storeTotals, tripsOf, type Purchase } from './spending';

let nextId = 0;

/** A remembered price; tests set only what they're about. Times are Chicago local. */
function bought(over: Partial<Purchase> & { at: string }): Purchase {
    nextId += 1;
    const { at, ...rest } = over;
    return {
        id: `p${nextId}`,
        shopping_item_id: `item${nextId}`,
        item_name: 'Milk',
        quantity: null,
        store_id: null,
        price_cents: 100,
        coupon_cents: null,
        recorded_at: new Date(at).toISOString(),
        ...rest,
    };
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T12:00:00-06:00'));
});
afterEach(() => vi.useRealTimers());

describe('netOf', () => {
    it('takes the coupon off the price', () => {
        expect(netOf(bought({ at: '2026-12-01T10:00:00-06:00', price_cents: 1899, coupon_cents: 300 }))).toBe(1599);
        expect(netOf(bought({ at: '2026-12-01T10:00:00-06:00', price_cents: 1899 }))).toBe(1899);
    });

    it('never goes below zero', () => {
        expect(netOf(bought({ at: '2026-12-01T10:00:00-06:00', price_cents: 200, coupon_cents: 500 }))).toBe(0);
    });
});

describe('latestPerItem', () => {
    it('keeps only the newest price for each item (rows come newest first)', () => {
        const newer = bought({ at: '2026-12-01T11:00:00-06:00', shopping_item_id: 'butter', price_cents: 760 });
        const older = bought({ at: '2026-12-01T10:00:00-06:00', shopping_item_id: 'butter', price_cents: 800 });
        const other = bought({ at: '2026-12-01T09:00:00-06:00', shopping_item_id: 'eggs' });
        expect(latestPerItem([newer, older, other])).toEqual([newer, other]);
    });

    it('counts every row recorded before items were linked', () => {
        const a = bought({ at: '2026-11-01T10:00:00-06:00', shopping_item_id: null });
        const b = bought({ at: '2026-11-01T10:00:00-06:00', shopping_item_id: null });
        expect(latestPerItem([a, b])).toHaveLength(2);
    });
});

describe('monthKey', () => {
    it('uses the local month', () => {
        expect(monthKey('2026-11-15T12:00:00-06:00')).toBe('2026-11');
        // 8 PM on Nov 30 in Chicago is already December in UTC; it still counts for November
        expect(monthKey('2026-11-30T20:00:00-06:00')).toBe('2026-11');
        expect(monthKey(new Date(2026, 0, 1))).toBe('2026-01');
    });
});

describe('monthTotals', () => {
    it('gives every month in the window, oldest first, empty ones included', () => {
        const months = monthTotals([], 6);
        expect(months.map((m) => m.key)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
        expect(months.every((m) => m.spent === 0 && m.saved === 0 && m.count === 0)).toBe(true);
    });

    it('adds up spending after coupons, and savings, per month', () => {
        const months = monthTotals(
            [
                bought({ at: '2026-12-01T10:00:00-06:00', price_cents: 1899, coupon_cents: 300 }),
                bought({ at: '2026-12-01T10:05:00-06:00', price_cents: 1249 }),
                bought({ at: '2026-11-29T15:00:00-06:00', price_cents: 999, coupon_cents: 100 }),
                // Late on Nov 30 in Chicago: November, even though it's December in UTC
                bought({ at: '2026-11-30T21:00:00-06:00', price_cents: 500 }),
                // Older than the window: left out
                bought({ at: '2026-03-10T10:00:00-06:00', price_cents: 9999 }),
            ],
            6,
        );
        const byKey = Object.fromEntries(months.map((m) => [m.key, m]));
        expect(byKey['2026-12']).toMatchObject({ spent: 1599 + 1249, saved: 300, count: 2 });
        expect(byKey['2026-11']).toMatchObject({ spent: 899 + 500, saved: 100, count: 2 });
        expect(months.reduce((sum, m) => sum + m.count, 0)).toBe(4);
    });

    it('crosses into the previous year', () => {
        vi.setSystemTime(new Date('2027-02-10T12:00:00-06:00'));
        expect(monthTotals([], 4).map((m) => m.key)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    });
});

describe('tripsOf', () => {
    it('groups by store and local day, newest trip first', () => {
        const trips = tripsOf([
            bought({ at: '2026-12-01T10:00:00-06:00', store_id: 'costco', price_cents: 1899, coupon_cents: 300 }),
            bought({ at: '2026-12-01T10:20:00-06:00', store_id: 'costco', price_cents: 1249 }),
            bought({ at: '2026-12-01T17:00:00-06:00', store_id: 'tj', price_cents: 129 }),
            bought({ at: '2026-11-29T09:00:00-06:00', store_id: 'costco', price_cents: 500 }),
            bought({ at: '2026-11-29T09:30:00-06:00', store_id: null, price_cents: 2499 }),
        ]);

        expect(trips).toHaveLength(4);
        expect(trips.slice(0, 2).map((t) => t.day.getDate())).toEqual([1, 1]);
        const costcoDec1 = trips.find((t) => t.store_id === 'costco' && t.day.getDate() === 1)!;
        expect(costcoDec1.purchases).toHaveLength(2);
        expect(costcoDec1.spent).toBe(1599 + 1249);
        expect(costcoDec1.saved).toBe(300);
        expect(trips.at(-1)!.day.getDate()).toBe(29);
    });

    it('keeps a late-evening trip on its local day', () => {
        // 10 PM on Nov 30 in Chicago and 9 AM the next morning are different trips
        const trips = tripsOf([
            bought({ at: '2026-11-30T22:00:00-06:00', store_id: 'costco' }),
            bought({ at: '2026-12-01T09:00:00-06:00', store_id: 'costco' }),
        ]);
        expect(trips.map((t) => `${t.day.getMonth() + 1}/${t.day.getDate()}`)).toEqual(['12/1', '11/30']);
    });
});

describe('storeTotals', () => {
    it('totals one month by store, largest first', () => {
        const totals = storeTotals(
            [
                bought({ at: '2026-12-01T10:00:00-06:00', store_id: 'tj', price_cents: 1099 }),
                bought({ at: '2026-12-01T10:00:00-06:00', store_id: 'costco', price_cents: 1899, coupon_cents: 300 }),
                bought({ at: '2026-12-02T10:00:00-06:00', store_id: 'costco', price_cents: 1249 }),
                bought({ at: '2026-12-02T10:00:00-06:00', store_id: null, price_cents: 2499 }),
                bought({ at: '2026-11-20T10:00:00-06:00', store_id: 'tj', price_cents: 9999 }),
            ],
            '2026-12',
        );
        expect(totals).toEqual([
            { store_id: 'costco', spent: 1599 + 1249 },
            { store_id: null, spent: 2499 },
            { store_id: 'tj', spent: 1099 },
        ]);
    });
});
