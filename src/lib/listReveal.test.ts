import { describe, expect, it } from 'vitest';
import { waitsBelowFold } from './listReveal';

describe('long-list reveal', () => {
    it('waits when a row starts below the fold', () => {
        expect(waitsBelowFold(601, 640)).toBe(true);
        expect(waitsBelowFold(3000, 640)).toBe(true);
    });

    it('leaves a row already on screen alone', () => {
        expect(waitsBelowFold(600, 640)).toBe(false);
        expect(waitsBelowFold(120, 640)).toBe(false);
    });
});
