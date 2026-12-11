import { describe, expect, it } from 'vitest';
import { parseFlyer, readFlyerLine } from './parseFlyer';

describe('readFlyerLine', () => {
    it('reads cents and a unit', () => {
        expect(readFlyerLine('Bananas 59¢ lb')).toEqual({ product: 'Bananas', priceCents: 59, unit: 'lb' });
    });

    it('reads dollars with a slash unit and tidies capitals', () => {
        expect(readFlyerLine('CHICKEN BREAST $1.99/LB')).toEqual({ product: 'Chicken Breast', priceCents: 199, unit: 'lb' });
    });

    it('splits a multi-buy into one price each', () => {
        expect(readFlyerLine('Greek Yogurt 2/$5')).toEqual({ product: 'Greek Yogurt', priceCents: 250, unit: 'each' });
        expect(readFlyerLine('Avocados 3 for $4')).toEqual({ product: 'Avocados', priceCents: 133, unit: 'each' });
    });

    it('reads a price before the name', () => {
        expect(readFlyerLine('$3.99 ea Sharp Cheddar')).toEqual({ product: 'Sharp Cheddar', priceCents: 399, unit: 'each' });
    });

    it('drops savings, old prices and lines with no product', () => {
        expect(readFlyerLine('SAVE $1.00')).toBeNull();
        expect(readFlyerLine('Reg. $4.99')).toBeNull();
        expect(readFlyerLine('$2.49')).toBeNull();
        expect(readFlyerLine('Fresh this week')).toBeNull();
    });

    it('drops card and limit wording from the name', () => {
        expect(readFlyerLine('Ground Beef $3.49 lb with card limit 2')).toEqual({ product: 'Ground Beef', priceCents: 349, unit: 'lb' });
    });
});

describe('parseFlyer', () => {
    it('keeps each product once and counts every line read', () => {
        const parsed = parseFlyer('WEEKLY SPECIALS\nBananas 59¢ lb\nbananas 69¢ lb\n\nEggs $2.99 doz\nSAVE $1.00');
        expect(parsed.linesRead).toBe(5);
        expect(parsed.lines).toEqual([
            { product: 'Bananas', priceCents: 59, unit: 'lb' },
            { product: 'Eggs', priceCents: 299, unit: 'dozen' },
        ]);
    });
});
