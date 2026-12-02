import { describe, expect, it } from 'vitest';
import { findDate, findStore, itemsTotal, parseReceipt } from './parseReceipt';

const today = new Date(2026, 11, 2, 12);

// Written the way the free reader returns real receipts: uneven spacing, codes, tax letters
const GROCERY = `
    KROGER
  1234 Main St  Springfield IL
     (555) 123-4567

BANANAS              1.29 F
  2.15 lb @ 0.60 /lb
MILK 2% GAL          3.49 F
BREAD WHEAT          2.99 F
  KROGER SAVINGS     0.50-
EGGS LARGE 12CT      4.29 F
COFFEE GROUND        8.99 T
  2 @ 4.50
PAPER TOWELS 6PK    12.49 T

          SUBTOTAL  33.04
          TAX        1.47
       **** TOTAL   34.51
VISA TEND           34.51
CHANGE DUE           0.00
12/01/2026 14:32  TR# 4471
TOTAL SAVINGS        0.50
`;

const COSTCO = `
COSTCO WHOLESALE
Springfield #482
E   1234567 KS ORGANIC EGGS     7.99 E
E   7654321 KS OLIVE OIL       15.99 E
    0000351  /7654321           3.00-
E   1112223 ROTISSERIE CHKN     4.99 E
SUBTOTAL                       25.97
TAX                             0.00
**** TOTAL                     25.97
XXXXXXXXXXXX4321 CHIP READ
AMOUNT: $25.97
11/28/26 18:05 482 12 340 99
`;

describe('parseReceipt', () => {
    it('reads a grocery receipt: store, date, items, coupons, tax and total', () => {
        const r = parseReceipt(GROCERY, { knownStores: ['Costco', 'Kroger'], today });
        expect(r.storeName).toBe('Kroger');
        expect(r.date).toBe('2026-12-01');
        expect(r.items.map((i) => i.name)).toEqual([
            'BANANAS',
            'MILK 2% GAL',
            'BREAD WHEAT',
            'EGGS LARGE 12CT',
            'COFFEE GROUND',
            'PAPER TOWELS 6PK',
        ]);
        expect(r.items[0]).toMatchObject({ priceCents: 129, quantity: '2.15 lb @ 0.60 /lb' });
        expect(r.items[2]).toMatchObject({ priceCents: 299, couponCents: 50 });
        expect(r.items[4]).toMatchObject({ priceCents: 899, quantity: '2 @ 4.50' });
        expect(r).toMatchObject({ subtotalCents: 3304, taxCents: 147, totalCents: 3451 });
        // Paying lines and savings summaries aren't items
        expect(r.items.some((i) => /VISA|CHANGE|SAVINGS/.test(i.name))).toBe(false);
        expect(itemsTotal(r)).toBe(3451);
    });

    it('reads a warehouse receipt with item codes and a coupon line', () => {
        const r = parseReceipt(COSTCO, { knownStores: ['Costco', 'Kroger'], today });
        expect(r.storeName).toBe('Costco');
        expect(r.date).toBe('2026-11-28');
        expect(r.items.map((i) => [i.name, i.priceCents, i.couponCents])).toEqual([
            ['KS ORGANIC EGGS', 799, 0],
            ['KS OLIVE OIL', 1599, 300],
            ['ROTISSERIE CHKN', 499, 0],
        ]);
        expect(r.totalCents).toBe(2597);
        expect(itemsTotal(r)).toBe(2597);
    });

    it('takes the first line as the store when it is not one of the household\'s', () => {
        expect(parseReceipt('Joe\'s Corner Market\n12/01/26\nAPPLES 2.00\nTOTAL 2.00', { today }).storeName).toBe("Joe's Corner Market");
    });

    it('handles decimal commas and prices with a dollar sign', () => {
        const r = parseReceipt('MARKET\nCHEESE $4,50\nTOTAL $4,50', { today });
        expect(r.items).toEqual([{ name: 'CHEESE', quantity: null, priceCents: 450, couponCents: 0 }]);
        expect(r.totalCents).toBe(450);
    });

    it('returns empty results rather than guessing from noise', () => {
        const r = parseReceipt('~~~ ### ...\n12 34 56', { today });
        expect(r.items).toEqual([]);
        expect(r.totalCents).toBeNull();
        expect(r.date).toBeNull();
    });
});

describe('findDate', () => {
    it('reads US and ISO dates, and two-digit years', () => {
        expect(findDate(['12/1/26 9:41 AM'], today)).toBe('2026-12-01');
        expect(findDate(['2026-11-30'], today)).toBe('2026-11-30');
        expect(findDate(['11-29-2026'], today)).toBe('2026-11-29');
    });

    it('skips impossible and future dates', () => {
        expect(findDate(['13/45/2026', '02/30/2026'], today)).toBeNull();
        expect(findDate(['12/25/2026', '11/30/2026'], today)).toBe('2026-11-30');
    });
});

describe('findStore', () => {
    it('matches a household store despite spacing and punctuation', () => {
        expect(findStore(["TRADER JOE'S", '#552'], ["Trader Joe's"])).toBe("Trader Joe's");
        expect(findStore(['WAL*MART SUPERCENTER'], ['Walmart'])).toBe('Walmart');
    });
});
