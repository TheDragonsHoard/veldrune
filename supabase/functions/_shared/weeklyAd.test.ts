import { describe, expect, it } from 'vitest';
import { AD_DEPARTMENTS, AD_SEARCHES, adDepartment, adImage, adItem, mergeAd, type AdProduct } from './weeklyAd';

const product = (id: string, regular: number, promo: number, patch: Partial<AdProduct> = {}): AdProduct => ({
    productId: id,
    description: `Product ${id}`,
    brand: 'Kroger',
    items: [{ size: '12 ct', price: { regular, promo } }],
    ...patch,
});

describe('weekly ad', () => {
    it('searches every department, each term once and long enough for Kroger', () => {
        const terms = AD_SEARCHES.map((s) => s.term);
        expect(new Set(terms).size).toBe(terms.length);
        expect(terms.every((t) => t.length >= 3)).toBe(true);
        for (const d of AD_DEPARTMENTS) expect(AD_SEARCHES.some((s) => s.department === d)).toBe(true);
    });

    it('keeps only products with a real sale price', () => {
        expect(adItem(product('1', 4.99, 3.99), 'Dairy & Eggs')).toMatchObject({ saleCents: 399, regularCents: 499, size: '12 ct', department: 'Dairy & Eggs' });
        expect(adItem(product('2', 4.99, 0), 'Dairy & Eggs')).toBeNull();
        expect(adItem(product('3', 4.99, 4.99), 'Dairy & Eggs')).toBeNull();
        expect(adItem(product('4', 0, 2), 'Dairy & Eggs')).toBeNull();
        expect(adItem({ ...product('5', 4.99, 3.99), productId: undefined }, 'Dairy & Eggs')).toBeNull();
    });

    it("files a product by Kroger's category when it's clear, else by the search", () => {
        expect(adDepartment(['Canned & Packaged'], 'Meat & Seafood')).toBe('Pantry');
        expect(adDepartment(['Natural & Organic', 'Frozen'], 'Produce')).toBe('Frozen');
        expect(adDepartment(['Natural & Organic'], 'Produce')).toBe('Produce');
        expect(adDepartment(undefined, 'Pets')).toBe('Pets');
        expect(adDepartment(['Pet Care'], 'Household')).toBe('Pets');
    });

    it('picks the featured photo at a modest size', () => {
        const images = [
            { perspective: 'back', sizes: [{ size: 'medium', url: 'https://img/back.jpg' }] },
            { perspective: 'front', featured: true, sizes: [{ size: 'xlarge', url: 'https://img/x.jpg' }, { size: 'small', url: 'https://img/s.jpg' }] },
        ];
        expect(adImage(product('1', 2, 1, { images }))).toBe('https://img/s.jpg');
        expect(adImage(product('1', 2, 1, { images: [{ featured: true, sizes: [{ size: 'medium', url: 'http://img/m.jpg' }] }] }))).toBeNull();
        expect(adImage(product('1', 2, 1))).toBeNull();
    });

    it('lists each product once, biggest share off first', () => {
        const merged = mergeAd([
            { department: 'Produce', products: [product('a', 4, 3), product('b', 10, 5), product('c', 3, 0)] },
            { department: 'Snacks', products: [product('a', 4, 3), product('d', 2, 1.8)] },
        ]);
        expect(merged.map((i) => i.productId)).toEqual(['b', 'a', 'd']);
        expect(merged.find((i) => i.productId === 'a')?.department).toBe('Produce');
    });
});
