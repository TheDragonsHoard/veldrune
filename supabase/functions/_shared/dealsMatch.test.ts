import { describe, expect, it } from 'vitest';
import { bestDeal, flippDeals, krogerDeal, krogerStock, matchesItem, openPricesDeal, searchTerm, type FoundDeal } from './dealsMatch';

describe('searchTerm', () => {
    it('keeps the words worth searching for', () => {
        expect(searchTerm('2 lb Ground Beef (80/20)')).toBe('ground beef');
        expect(searchTerm('Eggs, large')).toBe('eggs');
        expect(searchTerm('OJ')).toBeNull();
    });

    it('leaves out how much there is, so a quantity never picks the product', () => {
        expect(searchTerm('2 cups milk')).toBe('milk');
        expect(searchTerm('1 (14.5 oz) can diced tomatoes')).toBe('diced tomatoes');
        expect(searchTerm('3 cloves garlic')).toBe('garlic');
    });
});

describe('matchesItem', () => {
    it('needs every word, singular or plural', () => {
        expect(matchesItem('eggs', 'Kroger Grade A Large Egg 12 ct')).toBe(true);
        expect(matchesItem('Strawberries', 'Fresh Strawberry 1 lb')).toBe(true);
        expect(matchesItem('ground beef', 'Kroger Ground Turkey')).toBe(false);
        expect(matchesItem('milk', 'Kroger 2% Reduced Fat Milk')).toBe(true);
        expect(matchesItem('2 cups milk', 'Kroger 2% Reduced Fat Milk')).toBe(true);
        expect(matchesItem('3 cloves garlic', 'Fresh Garlic Bulb')).toBe(true);
    });

    it('wants the product to be that food, not something that mentions it', () => {
        expect(matchesItem('bananas', 'Dole Bananas')).toBe(true);
        expect(matchesItem('bananas', 'Naked Boosted Smoothie Strawberry Banana Machine')).toBe(false);
        expect(matchesItem('bananas', 'Banana Bread')).toBe(false);
        expect(matchesItem('bananas', 'Bolthouse Farms BH Protein Plus Dutch Chocolate Banana')).toBe(false);
        expect(matchesItem('bananas', 'Kroger Banana 1 lb')).toBe(true);
        expect(matchesItem('bread', 'Oroweat Oatnut Whole Grain Bread')).toBe(true);
        expect(matchesItem('coffee', 'Peet\'s Ground Coffee')).toBe(true);
    });

    it('lets a flavour or colour through, since that is still the food', () => {
        expect(matchesItem('milk', 'TruMoo Chocolate Milk')).toBe(true);
        expect(matchesItem('milk', 'Kroger 2% Reduced Fat Milk')).toBe(true);
        expect(matchesItem('bananas', 'Bolthouse Farms BH Protein Plus Dutch Chocolate Banana')).toBe(false);
    });

    it('turns away fortified drinks and coffees, which are another product', () => {
        expect(matchesItem('milk', 'Fairlife Core Power Protein Shake')).toBe(false);
        expect(matchesItem('milk', 'Horizon Organic Chocolate Milk')).toBe(true);
        expect(matchesItem('coffee', 'Starbucks Mocha Latte')).toBe(false);
    });

    it('reads a brick, block or shredded form as the food, not the kind of product', () => {
        expect(matchesItem('cream cheese', 'Philadelphia Original Cream Cheese Brick 8 oz')).toBe(true);
        expect(matchesItem('cheese', 'Tillamook Farmstyle Thick Cut Sharp Cheddar Shredded Cheese 8 oz')).toBe(true);
        expect(matchesItem('cheese', 'Kroger Colby Jack Block Cheese 16 oz')).toBe(true);
        expect(matchesItem('cream cheese', 'Kraft Original Microwavable Mac & Cheese Cup')).toBe(false);
    });

    it('still matches a product that is a named form of the watched item', () => {
        expect(matchesItem('chocolate milk', 'TruMoo Chocolate Milk')).toBe(true);
        expect(matchesItem('banana bread', 'Oroweat Banana Bread')).toBe(true);
        expect(matchesItem('toilet paper', 'Charmin Ultra Soft Toilet Paper 6 Mega XL Rolls')).toBe(true);
        expect(matchesItem('coffee', "Peet's Coffee, Big Bang, Medium Roast Ground Coffee - 10.5oz Bag")).toBe(true);
        expect(matchesItem('eggs', 'Kroger Grade A Large Eggs 12 ct')).toBe(true);
    });
});

describe('krogerDeal', () => {
    const eggs = {
        productId: '0001111060903',
        brand: 'Kroger',
        description: 'Kroger® Grade A Large Eggs',
        items: [{ size: '12 ct', price: { regular: 3.79, promo: 2.49 } }],
    };

    it('reads a sale at the chosen store', () => {
        expect(krogerDeal('Eggs', eggs, 'Kroger, Nashville')).toMatchObject({
            productName: 'Kroger® Grade A Large Eggs',
            brand: 'Kroger',
            size: '12 ct',
            saleCents: 249,
            regularCents: 379,
            storeLabel: 'Kroger, Nashville',
        });
    });

    it('skips items not on sale, and other products', () => {
        expect(krogerDeal('Eggs', { ...eggs, items: [{ size: '12 ct', price: { regular: 3.79, promo: 0 } }] }, null)).toBeNull();
        expect(krogerDeal('Eggs', { ...eggs, items: [{ price: { regular: 3.79, promo: 3.79 } }] }, null)).toBeNull();
        expect(krogerDeal('Bacon', eggs, null)).toBeNull();
        expect(
            krogerDeal('Bananas', { description: 'Naked Boosted Smoothie Strawberry Banana Machine', items: [{ price: { regular: 3.79, promo: 1.89 } }] }, null),
        ).toBeNull();
        expect(krogerDeal('Eggs', { description: 'Kroger Large Eggs' }, null)).toBeNull();
    });
});

describe('openPricesDeal', () => {
    const price = (date: string, price: number, extra: object = {}) => ({
        price,
        price_is_discounted: true,
        price_without_discount: 10.69,
        currency: 'USD',
        date,
        product_code: '0049000028911',
        product: { product_name: 'Diet Coke', brands: 'Coke', quantity: '144 fl oz' },
        location: { osm_name: 'Food Lion', osm_address_city: 'Nashville' },
        ...extra,
    });

    it('takes recent reported sales in dollars', () => {
        const deal = openPricesDeal('diet coke', [price('2026-11-20', 9), price('2026-11-28', 8.49)], '2026-12-03');
        expect(deal).toMatchObject({ saleCents: 849, regularCents: 1069, storeLabel: 'Food Lion, Nashville', seenOn: '2026-11-28' });
    });

    it('ignores old, full-price and other-currency reports', () => {
        expect(openPricesDeal('x', [price('2026-10-01', 5)], '2026-12-03')).toBeNull();
        expect(openPricesDeal('x', [price('2026-12-01', 5, { price_is_discounted: false })], '2026-12-03')).toBeNull();
        expect(openPricesDeal('x', [price('2026-12-01', 5, { currency: 'EUR' })], '2026-12-03')).toBeNull();
    });

    it('names an online store by its website', () => {
        const deal = openPricesDeal('x', [price('2026-12-01', 5, { location: { website_url: 'https://www.shoprite.com' } })], '2026-12-03');
        expect(deal?.storeLabel).toBe('shoprite.com');
    });
});

describe('flippDeals', () => {
    const flyer = (merchant: string, name: string, priceCents: number, validTo: string | null = '2026-12-13') => ({
        merchant,
        name,
        priceCents,
        brand: 'Store brand',
        validTo,
    });

    it('keeps the cheapest sale at each store for the watched item', () => {
        const deals = flippDeals('Milk', [
            flyer('Food Lion', 'Whole Milk', 289),
            flyer('Food Lion', 'Milk, 2%', 249),
            flyer('Aldi', 'Milk', 199),
            flyer('Food Lion', 'Almond milk', 399),
        ]);
        expect(deals.map((d) => [d.storeLabel, d.saleCents])).toEqual([
            ['Food Lion', 249],
            ['Aldi', 199],
        ]);
        expect(deals[0].seenOn).toBe('2026-12-13');
    });

    it('does not let another form of the food stand in for it', () => {
        expect(flippDeals('Bananas', [flyer('Walmart', 'Strawberry Banana Smoothie', 199)])).toEqual([]);
        expect(flippDeals('Cheese', [flyer('Aldi', 'Shredded Mozzarella Cheese', 299)])).toHaveLength(1);
    });

    it('leaves out a price it cannot use', () => {
        expect(flippDeals('Milk', [flyer('Aldi', 'Milk', 0)])).toEqual([]);
        expect(flippDeals('Milk', [])).toEqual([]);
    });
});

describe('krogerStock', () => {
    const product = (stockLevel?: string) => ({ description: 'Kroger 2% Milk', items: [{ inventory: stockLevel ? { stockLevel } : undefined }] });

    it('reads the three levels Kroger sends', () => {
        expect(krogerStock(product('HIGH'))).toBe('high');
        expect(krogerStock(product('LOW'))).toBe('low');
        expect(krogerStock(product('TEMPORARILY_OUT_OF_STOCK'))).toBe('out');
        expect(krogerStock(product('OUT_OF_STOCK'))).toBe('out');
    });

    it('says nothing when the answer has no stock, rather than guessing', () => {
        expect(krogerStock(product())).toBeNull();
        expect(krogerStock(product('PLENTY'))).toBeNull();
        expect(krogerStock({ items: [] })).toBeNull();
    });
});

describe('bestDeal', () => {
    const d = (sale: number, regular: number | null): FoundDeal => ({
        productName: `${sale}`, brand: null, size: null, saleCents: sale, regularCents: regular, storeLabel: null, seenOn: null, link: null,
    });

    it('prefers the biggest share off, then the lowest price', () => {
        expect(bestDeal([d(300, 400), d(200, 400), d(250, 500)])?.saleCents).toBe(200);
        expect(bestDeal([d(300, null), d(250, null)])?.saleCents).toBe(250);
        expect(bestDeal([])).toBeNull();
    });
});
