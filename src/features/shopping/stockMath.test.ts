import { describe, expect, it } from 'vitest';
import { stockAge, stockLabel, stockTone } from './stockMath';

describe('stock labels', () => {
    it('uses the words a shopper would', () => {
        expect(stockLabel('high')).toBe('In stock');
        expect(stockLabel('low')).toBe('Low stock');
        expect(stockLabel('out')).toBe('Out of stock');
    });

    it('reserves the alert for out of stock', () => {
        expect(stockTone('high')).toBe('ok');
        expect(stockTone('low')).toBe('warn');
        expect(stockTone('out')).toBe('alert');
    });
});

describe('stockAge', () => {
    const now = new Date('2026-12-08T18:00:00-06:00');

    it('counts local days, so an evening check is still today', () => {
        expect(stockAge('2026-12-08T08:00:00-06:00', now)).toBe('checked today');
        expect(stockAge('2026-12-08T23:30:00-06:00', new Date('2026-12-09T08:00:00-06:00'))).toBe(
            'checked yesterday',
        );
    });

    it('says how old it is after that', () => {
        expect(stockAge('2026-12-07T12:00:00-06:00', now)).toBe('checked yesterday');
        expect(stockAge('2026-12-05T12:00:00-06:00', now)).toBe('checked 3 days ago');
    });

    it('does not pretend to know when the time is unreadable', () => {
        expect(stockAge('not a date', now)).toBe('checked recently');
    });
});
