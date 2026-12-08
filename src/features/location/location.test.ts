import { describe, expect, it } from 'vitest';
import {
    DEFAULT_RADIUS_MILES,
    MAX_RADIUS_MILES,
    MIN_RADIUS_MILES,
    RADIUS_CHOICES,
    isValidZip,
    radiusProblem,
    radiusText,
    zipProblem,
} from './locationMath';

describe('ZIP codes', () => {
    it('takes exactly five digits', () => {
        expect(isValidZip('37203')).toBe(true);
        expect(isValidZip(' 37076 ')).toBe(true);
        expect(zipProblem('37203')).toBeNull();
    });

    it('says what is wrong, in words someone can act on', () => {
        expect(isValidZip('3720')).toBe(false);
        expect(isValidZip('372033')).toBe(false);
        expect(isValidZip('M5V 2H1')).toBe(false);
        expect(zipProblem('')).toBe('Enter the ZIP code to look up.');
        expect(zipProblem('3720')).toBe('A ZIP code is 5 digits, like 37203.');
    });
});

describe('radius', () => {
    it('offers the presets, the default among them', () => {
        expect(RADIUS_CHOICES).toContain(DEFAULT_RADIUS_MILES);
        expect([...RADIUS_CHOICES]).toEqual([5, 10, 25, 50]);
    });

    it('accepts a whole number inside the range', () => {
        expect(radiusProblem(1)).toBeNull();
        expect(radiusProblem(37)).toBeNull();
        expect(radiusProblem(MAX_RADIUS_MILES)).toBeNull();
    });

    it('refuses what is outside it, and says why', () => {
        expect(radiusProblem(null)).toBe('Choose how far to look for stores.');
        expect(radiusProblem(0)).toBe(`Choose between ${MIN_RADIUS_MILES} and ${MAX_RADIUS_MILES} miles.`);
        expect(radiusProblem(101)).toBe(`Choose between ${MIN_RADIUS_MILES} and ${MAX_RADIUS_MILES} miles.`);
        expect(radiusProblem(2.5)).toBe('Choose a whole number of miles.');
    });

    it('reads as a sentence', () => {
        expect(radiusText(1)).toBe('1 mile');
        expect(radiusText(25)).toBe('25 miles');
    });
});
