import { describe, expect, it } from 'vitest';
import { CROPS } from '../guide';
import { FRUITS } from './fruits';
import { HERBS } from './herbs';
import { VEGETABLES_1 } from './vegetables1';
import { VEGETABLES_2 } from './vegetables2';

const LIBRARY = { ...VEGETABLES_1, ...VEGETABLES_2, ...FRUITS, ...HERBS };

describe('garden library', () => {
    it('has a page for every crop in the guide, and nothing extra', () => {
        const guideKeys = CROPS.map((c) => c.key).sort();
        expect(Object.keys(LIBRARY).sort()).toEqual(guideKeys);
    });

    it('fills in the essentials for every crop', () => {
        for (const [key, info] of Object.entries(LIBRARY)) {
            expect(info.botanical, key).toBeTruthy();
            expect(info.about.length, key).toBeGreaterThan(30);
            expect(info.grow.ph[0], key).toBeLessThanOrEqual(info.grow.ph[1]);
            expect(info.harvest, key).toBeTruthy();
            expect(info.animals.note, key).toBeTruthy();
        }
    });

    it('flags the well-known pet poisons as toxic', () => {
        for (const key of ['onion', 'garlic', 'leek', 'chives', 'grape', 'muscadine', 'rhubarb', 'tomato', 'potato', 'elderberry', 'comfrey']) {
            expect(LIBRARY[key].animals.dogs, key).toBe('toxic');
        }
        for (const key of ['onion', 'garlic', 'leek', 'shallot', 'chives', 'meyer-lemon']) {
            expect(LIBRARY[key].animals.cats, key).toBe('toxic');
        }
    });
});
