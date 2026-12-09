import { describe, expect, it } from 'vitest';
import {
    readFoodDetail,
    readNutrients,
    readPortions,
    readSearchRow,
    scaleToGrams,
    searchTerms,
    servingOptions,
    type FdcFood,
} from './fdcFood.ts';

/** A Foundation food, in the shape the details endpoint returns. */
const oats: FdcFood = {
    fdcId: 173944,
    description: 'Oats, raw',
    dataType: 'SR Legacy',
    foodNutrients: [
        { nutrientNumber: '208', amount: 389 },
        { nutrientNumber: '203', amount: 16.89 },
        { nutrientNumber: '204', amount: 6.9 },
        { nutrientNumber: '205', amount: 66.27 },
        { nutrientNumber: '291', amount: 10.6 },
        { nutrientNumber: '306', amount: 429 },
    ],
    foodPortions: [
        { amount: 1, gramWeight: 81, modifier: 'cup', measureUnit: { name: 'cup' } },
        { amount: 1, gramWeight: 100, modifier: '100 g' },
    ],
};

/** A branded food, where the details endpoint nests the number. */
const granolaBar: FdcFood = {
    fdcId: 999001,
    description: 'GRANOLA BAR, PEANUT BUTTER',
    dataType: 'Branded',
    brandName: 'Test Brand',
    brandOwner: 'Test Brand LLC',
    servingSize: 40,
    servingSizeUnit: 'g',
    foodNutrients: [
        { nutrient: { number: '208' }, amount: 450 },
        { nutrient: { number: '203' }, amount: 10 },
        { nutrient: { number: '307' }, amount: 320 },
        { nutrient: { number: '601' }, amount: 0 },
    ],
    foodPortions: [{ amount: 1, gramWeight: 40, portionDescription: 'bar' }],
};

describe('reading a USDA food', () => {
    it('keeps the 15 values per 100 g in the units the journal stores', () => {
        const values = readNutrients(oats);
        expect(values.kcal).toBe(389);
        expect(values.protein).toBe(16.89);
        expect(values.fiber).toBe(10.6);
        expect(values.potassium).toBe(429);
        expect(Object.keys(values)).toHaveLength(15);
    });

    it('says null, not zero, where USDA has no value', () => {
        const values = readNutrients(oats);
        expect(values.cholesterol).toBeNull();
        expect(values.vitaminD).toBeNull();
        // A real zero is kept as a zero
        expect(readNutrients(granolaBar).cholesterol).toBe(0);
    });

    it('reads the chained nutrient shape branded foods use', () => {
        const values = readNutrients(granolaBar);
        expect(values.kcal).toBe(450);
        expect(values.protein).toBe(10);
        expect(values.sodium).toBe(320);
    });

    it('offers the label portions with their grams, biggest first', () => {
        const portions = readPortions(oats);
        expect(portions.map((p) => p.label)).toEqual(['100 g', '1 cup']);
        expect(portions.find((p) => p.label === '1 cup')?.grams).toBe(81);
    });

    it('adds the manufacturer serving when the portions miss it', () => {
        const options = servingOptions(granolaBar);
        expect(options.map((p) => p.grams)).toEqual([40, 100]);
    });

    it('always leaves 100 g to fall back on', () => {
        const options = servingOptions({ fdcId: 1, description: 'Mystery' });
        expect(options).toEqual([{ label: '100 g', grams: 100 }]);
    });

    it('scales a portion from the per-100 g values', () => {
        const half = scaleToGrams(readNutrients(oats), 40.5);
        expect(half.kcal).toBe(157.55);
        expect(half.cholesterol).toBeNull();
    });

    it('carries the brand for a branded food and nothing for a plain one', () => {
        expect(readSearchRow(granolaBar).brand).toBe('Test Brand');
        expect(readSearchRow(oats).brand).toBeNull();
    });

    it('gives the detail the portions the picker needs', () => {
        const detail = readFoodDetail(oats);
        expect(detail.description).toBe('Oats, raw');
        expect(detail.portions).toHaveLength(2);
        expect(detail.per100.kcal).toBe(389);
    });

    it('trims what is sent to USDA', () => {
        expect(searchTerms('  greek   yogurt ')).toBe('greek yogurt');
        expect(searchTerms('x'.repeat(200))).toHaveLength(100);
    });
});
