import { describe, expect, it } from 'vitest';
import { fromOpenFoodFacts, normalizeBarcode, parsePackageSize } from './productInfo';

describe('normalizeBarcode', () => {
    it('keeps digits and checks the length', () => {
        expect(normalizeBarcode('0 12345 67890 5')).toBe('012345678905');
        expect(normalizeBarcode('5000112637922')).toBe('5000112637922');
        expect(normalizeBarcode('96385074')).toBe('96385074');
        expect(normalizeBarcode('12345')).toBeNull();
        expect(normalizeBarcode('abc')).toBeNull();
        expect(normalizeBarcode('')).toBeNull();
    });

    it('treats a UPC read as a 13-digit EAN as the same product', () => {
        expect(normalizeBarcode('0012345678905')).toBe(normalizeBarcode('012345678905'));
    });
});

describe('parsePackageSize', () => {
    it('reads weights and volumes in the units the pantry compares', () => {
        expect(parsePackageSize('500 g')).toEqual({ amount: 500, unit: 'g' });
        expect(parsePackageSize('500g')).toEqual({ amount: 500, unit: 'g' });
        expect(parsePackageSize('1 kg')).toEqual({ amount: 1, unit: 'kg' });
        expect(parsePackageSize('16 oz')).toEqual({ amount: 16, unit: 'oz' });
        expect(parsePackageSize('2 lbs')).toEqual({ amount: 2, unit: 'lb' });
        expect(parsePackageSize('1 L')).toEqual({ amount: 1, unit: 'l' });
        expect(parsePackageSize('64 fl oz')).toEqual({ amount: 64, unit: 'fl oz' });
        expect(parsePackageSize('12 fl. oz')).toEqual({ amount: 12, unit: 'fl oz' });
    });

    it('converts European small units and decimal commas', () => {
        expect(parsePackageSize('33 cl')).toEqual({ amount: 330, unit: 'ml' });
        expect(parsePackageSize('1,5 l')).toEqual({ amount: 1.5, unit: 'l' });
        expect(parsePackageSize('5 dl')).toEqual({ amount: 500, unit: 'ml' });
    });

    it('counts multipacks and loose counts', () => {
        expect(parsePackageSize('12 x 355 ml')).toEqual({ amount: 12, unit: 'each' });
        expect(parsePackageSize('6 × 1 L')).toEqual({ amount: 6, unit: 'each' });
        expect(parsePackageSize('6 eggs')).toEqual({ amount: 6, unit: 'each' });
        expect(parsePackageSize('12')).toEqual({ amount: 12, unit: 'each' });
    });

    it('gives up on anything without a number', () => {
        expect(parsePackageSize('family size')).toBeNull();
        expect(parsePackageSize('')).toBeNull();
        expect(parsePackageSize(null)).toBeNull();
        expect(parsePackageSize('0 g')).toBeNull();
    });
});

describe('fromOpenFoodFacts', () => {
    it('takes the English name, first brand and package size', () => {
        expect(
            fromOpenFoodFacts({
                product_name: 'Crème de cacahuète',
                product_name_en: 'Creamy Peanut Butter',
                brands: 'Jif, J.M. Smucker',
                quantity: '16 oz',
                image_front_small_url: 'https://images.openfoodfacts.org/x.jpg',
            }),
        ).toEqual({
            name: 'Creamy Peanut Butter',
            brand: 'Jif',
            size: { amount: 16, unit: 'oz' },
            imageUrl: 'https://images.openfoodfacts.org/x.jpg',
        });
    });

    it('falls back to the local name, and drops what it can not use', () => {
        expect(fromOpenFoodFacts({ product_name: 'Haferflocken', image_front_small_url: 'http://insecure/x.jpg' })).toEqual({
            name: 'Haferflocken',
            brand: null,
            size: null,
            imageUrl: null,
        });
        expect(fromOpenFoodFacts({ brands: 'Nameless' })).toBeNull();
    });
});
