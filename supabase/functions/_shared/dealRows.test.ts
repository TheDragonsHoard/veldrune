import { describe, expect, it } from 'vitest';
import { adRow, dealRow, stockRow } from './dealRows';
import type { FoundDeal } from './dealsMatch';

const deal: FoundDeal = {
    productName: 'x'.repeat(250),
    brand: 'A'.repeat(90),
    size: '1'.repeat(50),
    storeLabel: 'S'.repeat(130),
    saleCents: 274,
    regularCents: 349,
    seenOn: '2026-12-05',
    link: 'https://example.com/p',
};

const item = { item_key: 'milk', item_name: 'Milk', reason: 'list' as const };

describe('dealRow', () => {
    it('keeps what the database holds, and trims what it would cut anyway', () => {
        const row = dealRow('house-1', item, 'kroger', deal);
        expect(row).toEqual({
            household_id: 'house-1',
            item_key: 'milk',
            item_name: 'Milk',
            reason: 'list',
            source: 'kroger',
            product_name: 'x'.repeat(200),
            brand: 'A'.repeat(80),
            size: '1'.repeat(40),
            store_label: 'S'.repeat(120),
            sale_cents: 274,
            regular_cents: 349,
            seen_on: '2026-12-05',
            link: 'https://example.com/p',
            branch_id: null,
        });
    });

    it('carries the branch a price is from', () => {
        expect(dealRow('house-1', item, 'kroger', deal, 'branch-7').branch_id).toBe('branch-7');
    });

    it('holds missing brands, sizes and stores as null', () => {
        const row = dealRow('house-1', { ...item, reason: 'usual' }, 'open_prices', {
            ...deal,
            brand: undefined,
            size: undefined,
            storeLabel: undefined,
        });
        expect(row.brand).toBeNull();
        expect(row.size).toBeNull();
        expect(row.store_label).toBeNull();
        expect(row.reason).toBe('usual');
    });
});

describe('adRow', () => {
    it('keeps every product field for the weekly ad', () => {
        expect(
            adRow({
                productId: 'p1',
                department: 'Dairy & Eggs',
                name: 'Milk',
                brand: 'Kroger',
                size: '1 gal',
                saleCents: 299,
                regularCents: 349,
                imageUrl: 'https://example.com/i.jpg',
                link: 'https://example.com/p',
            }),
        ).toEqual({
            product_id: 'p1',
            department: 'Dairy & Eggs',
            name: 'Milk',
            brand: 'Kroger',
            size: '1 gal',
            sale_cents: 299,
            regular_cents: 349,
            image_url: 'https://example.com/i.jpg',
            link: 'https://example.com/p',
        });
    });
});

describe('stockRow', () => {
    it('keeps the item, the store and the level', () => {
        expect(
            stockRow({ item_key: 'milk', item_name: 'Milk' }, '02600845', 'Kroger 2% Milk', 'low', '2026-12-08T12:00:00Z'),
        ).toEqual({
            location_id: '02600845',
            item_key: 'milk',
            item_name: 'Milk',
            product_name: 'Kroger 2% Milk',
            stock_level: 'low',
            checked_at: '2026-12-08T12:00:00Z',
        });
    });
});
