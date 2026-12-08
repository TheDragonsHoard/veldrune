import { describe, expect, it } from 'vitest';
import { placesWithSales } from './adPlaces';

const store = (id: string, label: string, count: number) => ({ id, label, count });

describe('placesWithSales', () => {
    it('keeps the stores with sales, in name order', () => {
        const chips = placesWithSales([store('s1', 'Kroger', 4), store('s2', 'ALDI', 2), store('s3', 'Publix', 0)], null);

        expect(chips.map((chip) => chip.label)).toEqual(['ALDI', 'Kroger']);
        expect(chips.map((chip) => chip.count)).toEqual([2, 4]);
    });

    it('keeps the store already chosen even when the search leaves it nothing', () => {
        const chips = placesWithSales([store('s1', 'Kroger', 4), store('s3', 'Publix', 0)], 's3');

        expect(chips.map((chip) => chip.label)).toEqual(['Kroger', 'Publix']);
        expect(chips.find((chip) => chip.id === 's3')?.count).toBe(0);
    });

    it('drops the other empty stores while one is chosen', () => {
        const chips = placesWithSales(
            [store('s1', 'Kroger', 0), store('s2', 'ALDI', 0), store('s3', 'Publix', 3)],
            's3',
        );

        expect(chips.map((chip) => chip.label)).toEqual(['Publix']);
    });
});
