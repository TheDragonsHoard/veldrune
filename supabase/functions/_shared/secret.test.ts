import { describe, expect, it } from 'vitest';
import { sameSecret } from './secret.ts';

describe('sameSecret', () => {
    it('holds only for the same text, whatever its length', () => {
        expect(sameSecret('abc', 'abc')).toBe(true);
        expect(sameSecret('', '')).toBe(true);
        expect(sameSecret('abc', 'abd')).toBe(false);
        expect(sameSecret('abc', 'abcd')).toBe(false);
        expect(sameSecret('', 'a')).toBe(false);
        expect(sameSecret('a', '')).toBe(false);
    });
});
