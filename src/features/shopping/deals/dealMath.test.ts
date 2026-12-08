import { describe, expect, it } from 'vitest';
import { cheapestStores, dealsByPlace, groupDeals, itemKey, percentOff, tidyName, type Deal, type PricePaid } from './dealMath';

describe('itemKey', () => {
    it('matches the database', () => {
        expect(itemKey('  Bananas ')).toBe('banana');
        expect(itemKey('BANANAS')).toBe('banana');
        expect(itemKey('Strawberries')).toBe('strawberry');
        expect(itemKey('Tomatoes')).toBe('tomato');
        expect(itemKey('Glass')).toBe('glass');
        expect(itemKey('2%  Milk')).toBe('2% milk');
    });
});

function deal(id: string, key: string, reason: Deal['reason'], sale: number, regular: number | null): Deal {
    return { id, item_key: key, item_name: key, reason, source: 'kroger', product_name: id, brand: null, size: null, store_label: null, sale_cents: sale, regular_cents: regular, seen_on: null, link: null, branch_id: null };
}

describe('dealsByPlace', () => {
    const branches = new Map([
        ['b1', { storeName: 'Kroger', label: '2201 21st Ave S, Nashville' }],
        ['b2', { storeName: 'Kroger', label: 'Hermitage' }],
    ]);
    const at = (d: Deal, where: Partial<Pick<Deal, 'branch_id' | 'store_label'>>): Deal => ({ ...d, ...where });

    it('groups by branch, then by the store a price names, then reported prices last', () => {
        const places = dealsByPlace(
            [
                at(deal('a', 'egg', 'usual', 300, 400), { branch_id: 'b1', store_label: 'Kroger, 2201 21st Ave S' }),
                at(deal('b', 'milk', 'list', 300, 350), { branch_id: 'b2', store_label: 'Kroger, Hermitage' }),
                at(deal('c', 'bread', 'list', 200, 300), { store_label: 'Food Lion, Old Hickory' }),
                deal('d', 'coffee', 'pinned', 899, 1099),
                at(deal('e', 'milk', 'list', 280, 350), { branch_id: 'b1', store_label: 'Kroger, 2201 21st Ave S' }),
            ],
            branches,
        );
        expect(places.map((p) => p.key)).toEqual(['branch:b1', 'store:food lion, old hickory', 'branch:b2', 'none']);
        expect(places[0]).toMatchObject({ storeName: 'Kroger', branchLabel: '2201 21st Ave S, Nashville' });
        // Most list items first; a tie goes by name. List items before usuals inside a place
        expect(places[0].deals.map((d) => d.id)).toEqual(['e', 'a']);
        expect(places[1]).toMatchObject({ storeName: 'Food Lion', branchLabel: 'Old Hickory' });
        expect(places[3].storeName).toBe('Other stores');
    });

    it('falls back to the store label when a branch is no longer chosen', () => {
        const [place] = dealsByPlace([at(deal('a', 'egg', 'list', 300, 400), { branch_id: 'gone', store_label: 'Kroger' })], branches);
        expect(place).toMatchObject({ key: 'store:kroger', storeName: 'Kroger', branchLabel: null });
    });
});

describe('deals', () => {
    it('work out percent off', () => {
        expect(percentOff({ sale_cents: 249, regular_cents: 379 })).toBe(34);
        expect(percentOff({ sale_cents: 249, regular_cents: null })).toBeNull();
        expect(percentOff({ sale_cents: 400, regular_cents: 379 })).toBeNull();
    });

    it('group by item, list first, best deal first', () => {
        const groups = groupDeals([
            deal('a', 'egg', 'usual', 300, 400),
            deal('b', 'milk', 'list', 300, 350),
            deal('c', 'egg', 'usual', 200, 400),
            deal('d', 'coffee', 'pinned', 899, 1099),
        ]);
        expect(groups.map((g) => g.itemKey)).toEqual(['milk', 'coffee', 'egg']);
        expect(groups[2].deals.map((d) => d.id)).toEqual(['c', 'a']);
    });
});

describe('cheapestStores', () => {
    const stores = new Map([['aldi', 'Aldi'], ['kroger', 'Kroger'], ['dg', 'Dollar General']]);
    const p = (key: string, store: string | null, cents: number, on: string, coupon = 0): PricePaid => ({
        item_key: key, store_id: store, price_cents: cents, coupon_cents: coupon, recorded_at: on,
    });

    it('uses the latest price at each store, after coupons, cheapest first', () => {
        const result = cheapestStores(
            [
                p('egg', 'kroger', 399, '2026-11-01'),
                p('egg', 'kroger', 349, '2026-11-20'),
                p('egg', 'aldi', 289, '2026-11-10'),
                p('egg', 'dg', 450, '2026-11-15', 100),
            ],
            stores,
            new Set(['egg']),
        );
        expect(result.get('egg')?.map((s) => `${s.storeName} ${s.cents}`)).toEqual(['Aldi 289', 'Kroger 349', 'Dollar General 350']);
    });

    it('needs two stores, and skips items not watched or without a store', () => {
        const result = cheapestStores(
            [p('milk', 'aldi', 300, '2026-11-01'), p('milk', null, 250, '2026-11-02'), p('bread', 'aldi', 200, '2026-11-01'), p('bread', 'kroger', 250, '2026-11-01')],
            stores,
            new Set(['milk']),
        );
        expect(result.size).toBe(0);
    });
});

describe('tidyName', () => {
    it('softens receipt capitals only', () => {
        expect(tidyName('BANANAS')).toBe('Bananas');
        expect(tidyName('COFFEE GROUND')).toBe('Coffee Ground');
        expect(tidyName('Greek yogurt')).toBe('Greek yogurt');
    });
});
