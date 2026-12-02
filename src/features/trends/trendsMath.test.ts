import { describe, expect, it } from 'vitest';
import { billsByCategory, countBy, itemStats, monthlySpending, priceChanges, storeStats, TAX_KEY, type TrendPurchase } from './trendsMath';

function bought(over: Partial<TrendPurchase> & { at: string }): TrendPurchase {
    const { at, ...rest } = over;
    return {
        item_key: 'milk',
        item_name: 'Milk',
        store_id: 's1',
        quantity: '1 gallon',
        price_cents: 349,
        coupon_cents: null,
        recorded_at: new Date(at).toISOString(),
        receipt_id: null,
        ...rest,
    };
}

const now = new Date('2026-12-02T12:00:00-06:00');

describe('monthlySpending', () => {
    it('splits each month into shopping and bills, oldest first', () => {
        const months = monthlySpending(
            [
                bought({ at: '2026-12-01T10:00:00-06:00', price_cents: 1000, coupon_cents: 200 }),
                // Late on Nov 30 in Chicago is still November
                bought({ at: '2026-11-30T21:00:00-06:00', price_cents: 500 }),
                bought({ at: '2025-01-15T10:00:00-06:00', price_cents: 9999 }), // outside the window
            ],
            [
                { category: 'housing', amount_cents: 150000, due_on: '2026-12-01' },
                { category: 'internet', amount_cents: 8000, due_on: '2026-11-15' },
            ],
            3,
            now,
        );
        expect(months.map((m) => [m.key, m.shopping, m.bills])).toEqual([
            ['2026-10', 0, 0],
            ['2026-11', 500, 8000],
            ['2026-12', 800, 150000],
        ]);
    });
});

describe('billsByCategory', () => {
    it('totals each category, largest first', () => {
        expect(
            billsByCategory([
                { category: 'internet', amount_cents: 8000, due_on: '2026-11-15' },
                { category: 'housing', amount_cents: 150000, due_on: '2026-11-01' },
                { category: 'internet', amount_cents: 8000, due_on: '2026-12-15' },
            ]),
        ).toEqual([
            { category: 'housing', total: 150000 },
            { category: 'internet', total: 16000 },
        ]);
    });
});

describe('storeStats', () => {
    it('counts trips as days shopped, with the average trip and last visit', () => {
        const stats = storeStats([
            bought({ at: '2026-12-01T10:00:00-06:00', store_id: 'costco', price_cents: 1000 }),
            bought({ at: '2026-12-01T10:05:00-06:00', store_id: 'costco', price_cents: 2000 }),
            bought({ at: '2026-11-20T10:00:00-06:00', store_id: 'costco', price_cents: 3000 }),
            bought({ at: '2026-11-25T10:00:00-06:00', store_id: null, price_cents: 500 }),
        ]);
        expect(stats).toEqual([
            { store_id: 'costco', spent: 6000, trips: 2, averageTrip: 3000, lastVisit: '2026-12-01' },
            { store_id: null, spent: 500, trips: 1, averageTrip: 500, lastVisit: '2026-11-25' },
        ]);
    });
});

describe('itemStats and priceChanges', () => {
    const purchases = [
        bought({ at: '2026-09-01T10:00:00-06:00', price_cents: 300, store_id: 'kroger' }),
        bought({ at: '2026-10-01T10:00:00-06:00', price_cents: 329, store_id: 'costco' }),
        bought({ at: '2026-12-01T10:00:00-06:00', price_cents: 360, store_id: 'costco', item_name: 'MILK 2% GAL' }),
        // A different size isn't compared with the gallons
        bought({ at: '2026-11-01T10:00:00-06:00', price_cents: 199, quantity: 'half gallon', store_id: 'costco' }),
        bought({ at: '2026-11-01T10:00:00-06:00', item_key: 'eggs', item_name: 'Eggs', price_cents: 429, quantity: null }),
        bought({ at: '2026-11-05T10:00:00-06:00', item_key: 'eggs', item_name: 'Eggs', price_cents: 449, quantity: null }),
        bought({ at: '2026-11-01T10:00:00-06:00', item_key: TAX_KEY, item_name: 'Tax', price_cents: 120 }),
    ];

    it('counts, totals, and finds the usual store and the latest name', () => {
        const milk = itemStats(purchases).find((i) => i.key === 'milk')!;
        expect(milk).toMatchObject({ name: 'MILK 2% GAL', count: 4, spent: 300 + 329 + 360 + 199, usualStore: 'costco' });
    });

    it('compares the latest price with the first of the same size', () => {
        const milk = itemStats(purchases).find((i) => i.key === 'milk')!;
        expect(milk.change).toEqual({ from: 300, to: 360, percent: 20 });
    });

    it('ignores tax, and changes over too short a time', () => {
        const stats = itemStats(purchases);
        expect(stats.some((i) => i.key === TAX_KEY)).toBe(false);
        expect(stats.find((i) => i.key === 'eggs')!.change).toBeNull(); // 4 days apart
        expect(priceChanges(stats).map((i) => i.key)).toEqual(['milk']);
    });
});

describe('countBy', () => {
    it('counts names case-insensitively, most first, newest breaking ties', () => {
        const rows = [
            { title: 'Risotto', at: '2026-11-01' },
            { title: 'Tacos', at: '2026-11-20' },
            { title: 'risotto ', at: '2026-11-10' },
            { title: 'Soup', at: '2026-11-25' },
        ];
        expect(countBy(rows, (r) => r.title, (r) => r.at)).toEqual([
            { name: 'Risotto', count: 2, last: '2026-11-10' },
            { name: 'Soup', count: 1, last: '2026-11-25' },
            { name: 'Tacos', count: 1, last: '2026-11-20' },
        ]);
    });
});
