import { describe, expect, it } from 'vitest';
import { flyersFrom, groceryFlyers, itemsFrom, onePerMerchant, priceCents } from './flippRead';

/** The shape of a live flyer answer for ZIP 37203, trimmed to what is read. */
const ANSWER = {
    flyers: [
        {
            id: 8249434,
            merchant: 'Food Lion',
            categories: ['All Flyers', 'Groceries'],
            valid_from: '2026-12-02T01:00:00-05:00',
            valid_to: '2026-12-08T23:59:59-05:00',
            merchant_logo: 'https://images.wishabi.net/merchants/2100/large',
            thumbnail_url: 'https://f.wishabi.net/flyers/8249434/web_premium/1.jpg',
        },
        { id: 8235736, merchant: 'ALDI', categories: ['All Flyers', 'Groceries'], valid_from: null, valid_to: null },
        { id: 8256691, merchant: "Dick's Sporting Goods", categories: ['All Flyers', 'Specialty'] },
        // A store name without an id, which would be nothing to file items under
        { id: null, merchant: 'Phantom Market', categories: ['Groceries'] },
    ],
    coupons: [{ id: 1, name: 'A coupon, not a flyer' }],
};

describe('flyersFrom', () => {
    it('reads every flyer with an id and a store name', () => {
        const flyers = flyersFrom(ANSWER);
        expect(flyers.map((f) => f.merchant)).toEqual(['Food Lion', 'ALDI', "Dick's Sporting Goods"]);
        expect(flyers[0]).toMatchObject({
            id: 8249434,
            categories: ['All Flyers', 'Groceries'],
            thumbnail: 'https://f.wishabi.net/flyers/8249434/web_premium/1.jpg',
        });
    });

    it('answers nothing for an answer it does not recognise', () => {
        expect(flyersFrom(null)).toEqual([]);
        expect(flyersFrom({})).toEqual([]);
        expect(flyersFrom('nonsense')).toEqual([]);
        expect(flyersFrom({ flyers: 'nonsense' })).toEqual([]);
    });
});

describe('groceryFlyers', () => {
    it('keeps only the grocery flyers', () => {
        expect(groceryFlyers(flyersFrom(ANSWER)).map((f) => f.merchant)).toEqual(['Food Lion', 'ALDI']);
    });

    it('keeps every grocery store, not just the ones a household listed', () => {
        const flyers = flyersFrom({
            flyers: [
                { id: 1, merchant: 'Food Lion', categories: ['Groceries'] },
                { id: 2, merchant: 'Kroger', categories: ['Groceries'] },
                { id: 3, merchant: 'Publix', categories: ['Groceries'] },
                { id: 4, merchant: 'Sprouts Farmers Market', categories: ['Groceries'] },
                { id: 5, merchant: 'Dollar General', categories: ['Groceries'] },
                { id: 6, merchant: 'GameStop', categories: ['Electronics'] },
            ],
        });
        expect(groceryFlyers(flyers).map((f) => f.merchant)).toEqual([
            'Food Lion',
            'Kroger',
            'Publix',
            'Sprouts Farmers Market',
            'Dollar General',
        ]);
    });
});

describe('onePerMerchant', () => {
    const flyer = (id: number, merchant: string, validTo: string | null = null) => ({
        id,
        merchant,
        categories: ['Groceries'],
        validFrom: null,
        validTo,
        merchantLogo: null,
        thumbnail: null,
    });
    const items = (count: number) => Array.from({ length: count }, (_, i) => i);

    it('keeps one flyer per store: the one with the most items', () => {
        const entries = [
            { flyer: flyer(1, 'ALDI'), items: items(3) },
            { flyer: flyer(2, 'Kroger'), items: items(5) },
            { flyer: flyer(3, 'aldi'), items: items(9) },
        ];
        const kept = onePerMerchant(entries);
        expect(kept.map((e) => e.flyer.id).sort()).toEqual([2, 3]);
    });

    it('breaks a tie with the flyer that runs latest, then the higher id', () => {
        expect(onePerMerchant([
            { flyer: flyer(1, 'Publix', '2026-12-08T00:00:00-05:00'), items: items(4) },
            { flyer: flyer(2, 'Publix', '2026-12-15T00:00:00-05:00'), items: items(4) },
        ])[0].flyer.id).toBe(2);
        expect(onePerMerchant([
            { flyer: flyer(7, 'Target'), items: items(4) },
            { flyer: flyer(8, 'Target'), items: items(4) },
        ])[0].flyer.id).toBe(8);
    });
});

describe('priceCents', () => {
    it('reads a plain price, with or without a dollar sign', () => {
        expect(priceCents('3.99')).toBe(399);
        expect(priceCents('$2.50')).toBe(250);
        expect(priceCents('10')).toBe(1000);
        expect(priceCents(4.25)).toBe(425);
    });

    it('leaves anything that is not one number uncounted', () => {
        expect(priceCents('2/$5')).toBeNull();
        expect(priceCents('3 for 5.00')).toBeNull();
        expect(priceCents('Free')).toBeNull();
        expect(priceCents('')).toBeNull();
        expect(priceCents(null)).toBeNull();
        expect(priceCents(0)).toBeNull();
    });
});

describe('itemsFrom', () => {
    const items = [
        { id: 1, name: 'Tropical Fruit Bowl', price: '3.99', brand: null, cutout_image_url: 'https://f.wishabi.net/page_items/1/x.jpg' },
        { id: 2, name: 'Whole Milk', price: '2.49', brand: 'Food Lion' },
        // No price to show
        { id: 3, name: 'Something by weight', price: null },
        // A multi-buy, which is left out rather than guessed at
        { id: 4, name: 'Soda', price: '2/$5' },
        // Named twice in one answer
        { id: 1, name: 'Tropical Fruit Bowl', price: '3.99' },
        { id: 5, price: '1.00' },
    ];

    it('keeps the named, priced items once each', () => {
        const read = itemsFrom(items, 8249434);
        expect(read.map((i) => i.name)).toEqual(['Tropical Fruit Bowl', 'Whole Milk']);
        expect(read[0]).toMatchObject({ flyerId: 8249434, priceCents: 399, brand: null });
        expect(read[1].brand).toBe('Food Lion');
    });

    it('reads an answer that wraps its items as well as a bare list', () => {
        expect(itemsFrom({ items }, 1)).toHaveLength(2);
        expect(itemsFrom({}, 1)).toEqual([]);
        expect(itemsFrom(null, 1)).toEqual([]);
    });

    it('stops at the limit the tab asks for', () => {
        expect(itemsFrom(items, 1, 1).map((i) => i.name)).toEqual(['Tropical Fruit Bowl']);
    });
});

describe('answers fitted to the database checks', () => {
    it('cuts a long item name and brand, and drops a non-https image', () => {
        const [item] = itemsFrom(
            [
                {
                    id: 9,
                    name: 'A'.repeat(260),
                    price: '1.99',
                    brand: 'B'.repeat(120),
                    cutout_image_url: 'http://insecure.example/x.jpg',
                },
            ],
            1,
        );
        expect(item.name).toHaveLength(200);
        expect(item.brand).toHaveLength(80);
        expect(item.imageUrl).toBeNull();
    });

    it('cuts a long store name and drops a non-https logo or thumbnail', () => {
        const [flyer] = flyersFrom({
            flyers: [
                {
                    id: 5,
                    merchant: 'M'.repeat(140),
                    categories: ['Groceries'],
                    merchant_logo: 'http://insecure.example/logo.png',
                    thumbnail_url: 'http://insecure.example/1.jpg',
                },
            ],
        });
        expect(flyer.merchant).toHaveLength(120);
        expect(flyer.merchantLogo).toBeNull();
        expect(flyer.thumbnail).toBeNull();
    });
});
