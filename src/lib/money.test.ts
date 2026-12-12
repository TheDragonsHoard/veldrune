import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    centsToInput,
    couponExpired,
    couponSavings,
    formatCents,
    parseDollars,
    totalsFor,
    totalsText,
} from './money';
import type { ShoppingItem } from '../features/shopping/shoppingApi';

/** A shopping item with sensible defaults; tests set only what they're about. */
function item(over: Partial<ShoppingItem> = {}): ShoppingItem {
    return {
        id: over.id ?? 'i1',
        store_id: null,
        name: 'Milk',
        quantity: null,
        notes: null,
        added_by: null,
        checked_at: null,
        price_cents: null,
        price_is_estimate: false,
        coupon_note: null,
        coupon_cents: null,
        coupon_expires_on: null,
        restocked_at: null,
        ...over,
    };
}

describe('formatCents', () => {
    it('shows dollars and cents', () => {
        expect(formatCents(349)).toBe('$3.49');
        expect(formatCents(0)).toBe('$0.00');
        expect(formatCents(5)).toBe('$0.05');
    });

    it('adds thousands separators', () => {
        expect(formatCents(123456)).toBe('$1,234.56');
    });
});

describe('parseDollars', () => {
    it('reads plain amounts, a dollar sign and commas', () => {
        expect(parseDollars('3.49')).toBe(349);
        expect(parseDollars('$3.49')).toBe(349);
        expect(parseDollars('3')).toBe(300);
        expect(parseDollars('1,299.5')).toBe(129950);
        expect(parseDollars('.5')).toBe(50);
        expect(parseDollars('  2.10  ')).toBe(210);
    });

    it('treats an empty field as no price', () => {
        expect(parseDollars('')).toBeNull();
        expect(parseDollars('   ')).toBeNull();
    });

    it('rejects anything that is not an amount', () => {
        expect(parseDollars('abc')).toBeNaN();
        expect(parseDollars('3.499')).toBeNaN();
        expect(parseDollars('-2')).toBeNaN();
        expect(parseDollars('3.4.5')).toBeNaN();
    });

    it('rounds to whole cents without floating-point drift', () => {
        // 0.29 * 100 is 28.999999999999996 in floating point
        expect(parseDollars('0.29')).toBe(29);
        expect(parseDollars('19.99')).toBe(1999);
    });
});

describe('centsToInput', () => {
    it('turns cents back into what the field shows', () => {
        expect(centsToInput(349)).toBe('3.49');
        expect(centsToInput(300)).toBe('3.00');
        expect(centsToInput(null)).toBe('');
    });

    it('round-trips with parseDollars', () => {
        for (const cents of [0, 1, 99, 100, 1999, 123456]) {
            expect(parseDollars(centsToInput(cents))).toBe(cents);
        }
    });
});

describe('coupons', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        // Wednesday Dec 2, 2026, early evening in Chicago
        vi.setSystemTime(new Date('2026-12-02T18:30:00-06:00'));
    });
    afterEach(() => vi.useRealTimers());

    it('count until the end of their last day', () => {
        expect(couponExpired(item({ coupon_cents: 100, coupon_expires_on: '2026-12-02' }))).toBe(false);
        expect(couponExpired(item({ coupon_cents: 100, coupon_expires_on: '2026-12-01' }))).toBe(true);
        expect(couponExpired(item({ coupon_cents: 100, coupon_expires_on: '2026-12-09' }))).toBe(false);
    });

    it('use the local day, not UTC', () => {
        // 11:30 PM in Chicago is already Dec 3 in UTC; a coupon ending Dec 2 is still good
        vi.setSystemTime(new Date('2026-12-02T23:30:00-06:00'));
        expect(couponExpired(item({ coupon_cents: 100, coupon_expires_on: '2026-12-02' }))).toBe(false);
    });

    it('never expire without a date', () => {
        expect(couponExpired(item({ coupon_cents: 100 }))).toBe(false);
    });

    it('save their amount only while good', () => {
        expect(couponSavings(item({ coupon_cents: 150, coupon_expires_on: '2026-12-05' }))).toBe(150);
        expect(couponSavings(item({ coupon_cents: 150, coupon_expires_on: '2026-11-30' }))).toBe(0);
        expect(couponSavings(item({ coupon_cents: 150 }))).toBe(150);
        expect(couponSavings(item({ coupon_note: 'Buy 2' }))).toBe(0);
    });
});

describe('totalsFor', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-02T12:00:00-06:00'));
    });
    afterEach(() => vi.useRealTimers());

    it('adds up only what is still to buy', () => {
        const totals = totalsFor([
            item({ id: 'a', price_cents: 1899, coupon_cents: 300, coupon_expires_on: '2026-12-05' }),
            item({ id: 'b', price_cents: 1249, price_is_estimate: true }),
            item({ id: 'c' }),
            item({ id: 'd', price_cents: 2499, coupon_cents: 500, coupon_expires_on: '2026-11-29' }),
            // Already bought: left out entirely, coupon and all
            item({ id: 'e', price_cents: 389, coupon_cents: 100, checked_at: '2026-12-01T10:00:00Z' }),
        ]);
        expect(totals).toEqual({
            subtotal: 1899 + 1249 + 2499,
            savings: 300, // the expired coupon on d doesn't count
            unpriced: 1,
            estimated: true,
            count: 4,
        });
    });

    it('is empty for an empty list', () => {
        expect(totalsFor([])).toEqual({ subtotal: 0, savings: 0, unpriced: 0, estimated: false, count: 0 });
    });

    it('only calls it an estimate when a priced item is estimated', () => {
        expect(totalsFor([item({ price_cents: 500 })]).estimated).toBe(false);
        // An estimate flag without a price doesn't make the total an estimate
        expect(totalsFor([item({ price_cents: 500 }), item({ id: 'x', price_is_estimate: true })]).estimated).toBe(false);
    });
});

describe('totalsText', () => {
    const base = { subtotal: 0, savings: 0, unpriced: 0, estimated: false, count: 0 };

    it('says nothing when there is nothing to buy or nothing priced', () => {
        expect(totalsText(base)).toBeNull();
        expect(totalsText({ ...base, count: 3, unpriced: 3 })).toBeNull();
    });

    it('shows the total after coupons', () => {
        expect(totalsText({ ...base, subtotal: 5647, savings: 300, count: 4 })).toBe(
            '$53.47 · $3.00 off with coupons',
        );
    });

    it('says About when any price is an estimate, and counts unpriced items', () => {
        expect(totalsText({ subtotal: 5647, savings: 300, unpriced: 1, estimated: true, count: 4 })).toBe(
            'About $53.47 · $3.00 off with coupons · 1 without a price',
        );
    });

    it('never goes below zero when coupons exceed the prices', () => {
        expect(totalsText({ ...base, subtotal: 200, savings: 500, count: 1 })).toBe('$0.00 · $5.00 off with coupons');
    });
});
