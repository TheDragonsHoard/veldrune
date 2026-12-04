import { describe, expect, it } from 'vitest';
import { amountText, available, formatChange, formatPoints, parseAmount } from './allowanceMath';

describe('formatPoints', () => {
    it('shows money when the allowance is in dollars', () => {
        expect(formatPoints(250, true)).toBe('$2.50');
        expect(formatPoints(5, true)).toBe('$0.05');
        expect(formatPoints(-1000, true)).toBe('−$10.00');
    });
    it('shows points otherwise', () => {
        expect(formatPoints(1, false)).toBe('1 point');
        expect(formatPoints(1250, false)).toBe('1,250 points');
        expect(formatPoints(0, false)).toBe('0 points');
    });
    it('marks earnings with a plus', () => {
        expect(formatChange(75, true)).toBe('+$0.75');
        expect(formatChange(-400, false)).toBe('−400 points');
    });
});

describe('parseAmount', () => {
    it('reads dollars as cents', () => {
        expect(parseAmount('2.50', true)).toBe(250);
        expect(parseAmount('$3', true)).toBe(300);
        expect(parseAmount('.75', true)).toBe(75);
        expect(parseAmount('1,000', true)).toBe(100000);
        expect(parseAmount('2.555', true)).toBeNull();
        expect(parseAmount('abc', true)).toBeNull();
    });
    it('reads whole points', () => {
        expect(parseAmount('40', false)).toBe(40);
        expect(parseAmount('4.5', false)).toBeNull();
        expect(parseAmount('', false)).toBeNull();
    });
    it('writes amounts back for editing', () => {
        expect(amountText(250, true)).toBe('2.50');
        expect(amountText(40, false)).toBe('40');
        expect(amountText(0, true)).toBe('');
    });
});

describe('available', () => {
    it('holds back what pending requests need', () => {
        expect(available(500, 400)).toBe(100);
        expect(available(100, 400)).toBe(0);
    });
});
