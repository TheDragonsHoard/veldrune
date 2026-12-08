import { describe, expect, it } from 'vitest';
import type { StoreRow } from '../stores/storeMath';
import type { FlippData, Flyer, FlyerItem } from './flippApi';
import { groupFlyerSales, matchesWords, searchWords } from './flyerGroups';

const store = (id: string, name: string, following = true): StoreRow => ({ id, name, created_by: null, following });

const flyer = (flyerId: number, merchant: string, itemCount: number): Flyer => ({
    flyerId,
    merchant,
    merchantLogo: null,
    thumbnail: null,
    validFrom: null,
    validTo: null,
    itemCount,
});

const item = (itemId: number, flyerId: number, name: string, brand: string | null = null): FlyerItem => ({
    itemId,
    flyerId,
    name,
    brand,
    priceCents: 199,
    imageUrl: null,
});

function flipp(over: Partial<FlippData> = {}): FlippData {
    return {
        enabled: true,
        zip: '37203',
        merchants: [],
        flyers: [],
        items: [],
        requests: [],
        run: { at: null, flyers: 0, items: 0, error: null },
        ...over,
    };
}

const STORES = [store('s1', 'Kroger'), store('s2', 'ALDI'), store('s3', 'Food Lion', false)];

describe('searchWords and matchesWords', () => {
    it('matches every word in any order and any case', () => {
        expect(matchesWords('Whole Milk, Gallon', searchWords('  milk   WHOLE '))).toBe(true);
        expect(matchesWords('Whole Milk, Gallon', searchWords('milk skim'))).toBe(false);
    });

    it('matches everything when there is no search', () => {
        expect(matchesWords('Anything', searchWords('   '))).toBe(true);
    });
});

describe('groupFlyerSales', () => {
    it('keeps only the stores the household follows', () => {
        const data = flipp({
            flyers: [flyer(1, 'Food Lion', 2), flyer(2, 'ALDI', 1)],
            items: [item(10, 1, 'Sandwich Bread'), item(11, 2, 'Cheddar Cheese Block')],
        });

        const groups = groupFlyerSales(data, STORES);

        expect(groups.map((group) => group.store.name)).toEqual(['ALDI']);
        expect(groups[0].items.map((sale) => sale.name)).toEqual(['Cheddar Cheese Block']);
    });

    it('shows the bigger book when a store sends two', () => {
        const data = flipp({
            flyers: [flyer(1, 'Kroger', 2), flyer(2, 'Kroger', 6)],
            items: [item(10, 1, 'Hass Avocados'), item(11, 2, 'Sparkling Water')],
        });

        const groups = groupFlyerSales(data, STORES);

        expect(groups).toHaveLength(1);
        expect(groups[0].flyer.flyerId).toBe(2);
        expect(groups[0].items.map((sale) => sale.name)).toEqual(['Sparkling Water']);
    });

    it('holds only the stores Flipp was asked about', () => {
        const data = flipp({
            merchants: ['ALDI'],
            flyers: [flyer(1, 'Kroger', 1), flyer(2, 'ALDI', 1)],
            items: [item(10, 1, 'Milk'), item(11, 2, 'Cheddar Cheese Block')],
        });

        expect(groupFlyerSales(data, STORES).map((group) => group.store.name)).toEqual(['ALDI']);
    });

    it('narrows with the search and drops a store left with nothing', () => {
        const data = flipp({
            flyers: [flyer(1, 'Kroger', 2), flyer(2, 'ALDI', 1)],
            items: [item(10, 1, 'Whole Milk, Gallon', 'Kroger'), item(11, 1, 'Hass Avocados'), item(12, 2, 'Cheddar Cheese Block')],
        });

        const groups = groupFlyerSales(data, STORES, 'milk');

        expect(groups.map((group) => group.store.name)).toEqual(['Kroger']);
        expect(groups[0].items.map((sale) => sale.name)).toEqual(['Whole Milk, Gallon']);
    });

    it('shows nothing while flyers are off', () => {
        const data = flipp({ enabled: false, flyers: [flyer(1, 'Kroger', 1)], items: [item(10, 1, 'Milk')] });

        expect(groupFlyerSales(data, STORES)).toEqual([]);
        expect(groupFlyerSales(undefined, STORES)).toEqual([]);
    });
});
