import { describe, expect, it } from 'vitest';
import { FOODS } from './foods';
import { nutritionFlags } from './nutritionFlags';
import { planNutrition } from './planNutrition';
import { bestFdcMatch, fdcGrams, fdcNutrition, formatAmount, gramsOf, leadingNumber, matchFood, nameKey, percentDV, recipeNutrition, usdaQuery, type Food } from './nutritionMath';

const byName = (name: string) => matchFood(name, FOODS);

describe('the built-in foods', () => {
    it('gives every name to one food only', () => {
        const seen = new Map<string, string>();
        for (const f of FOODS) {
            for (const n of f.names) {
                expect(n, `${n} is lowercase`).toBe(nameKey(n));
                expect(seen.get(n), `${n} is in ${seen.get(n)} and ${f.label}`).toBeUndefined();
                seen.set(n, f.label);
            }
        }
    });

    it('has believable values', () => {
        for (const f of FOODS) {
            const v = f.per100;
            // Energy from protein, carbs and fat, within reason (fiber counts for less; alcohol
            // and cocoa's own USDA factors bend it, and spices are too small to matter)
            const atwater = v.protein * 4 + (v.carbs - v.fiber) * 4 + v.fiber * 2 + v.fat * 9;
            const skip = /bourbon|baking_powder|wine|beer|cocoa|vanilla|pepper|cumin|paprika|chili_powder|cayenne|cinnamon|curry|oregano|italian|turmeric|ginger|coffee|yeast|tartar|seasoning|mustard/;
            if (v.kcal > 50 && !skip.test(f.key)) expect(Math.abs(atwater - v.kcal) / v.kcal, f.label).toBeLessThan(0.25);
            expect(v.satFat, f.label).toBeLessThanOrEqual(v.fat + 0.01);
            expect(v.sugar, f.label).toBeLessThanOrEqual(v.carbs + 0.5); // USDA measures sugars separately: milk shows a little more
            expect(v.protein + v.carbs + v.fat, f.label).toBeLessThanOrEqual(101);
        }
    });

    it('matches the longest name, whole words only', () => {
        expect(byName('peanut butter')?.key).toBe('peanut_butter');
        expect(byName('unsalted butter, softened')?.key).toBe('unsalted_butter');
        expect(byName('butter')?.key).toBe('butter');
        expect(byName('buttermilk')?.key).toBe('buttermilk');
        expect(byName('large eggs')?.key).toBe('egg');
        expect(byName('eggplant')?.key).toBe('eggplant');
        expect(byName('red pepper flakes')?.key).toBe('cayenne');
        expect(byName('chipotle peppers in adobo')?.key).toBe('jalape_o');
        expect(byName('boneless skinless chicken breasts')?.key).toBe('chicken_breast');
        expect(byName('low-sodium chicken broth')?.key).toBe('low_sodium_chicken_broth');
        expect(byName('cornstarch')?.key).toBe('cornstarch');
        expect(byName('popcorn')).toBeNull();
        expect(byName('dragon fruit')).toBeNull();
    });
});

describe('amounts', () => {
    const flour = byName('flour')!;
    const garlic = byName('garlic')!;
    const tomatoes = byName('diced tomatoes')!;

    it('reads numbers', () => {
        expect(leadingNumber('1 1/2 cups')?.value).toBe(1.5);
        expect(leadingNumber('1½ cups')?.value).toBe(1.5);
        expect(leadingNumber('¾ cup')?.value).toBe(0.75);
        expect(leadingNumber('2-3 cloves')?.value).toBe(3);
        expect(leadingNumber('a pinch')?.value).toBe(1);
        expect(leadingNumber('to taste')).toBeNull();
    });

    it('turns volumes, weights and pieces into grams', () => {
        expect(gramsOf('2 cups', flour)).toEqual({ grams: 250 });
        expect(gramsOf('1 tbsp', flour)).toEqual({ grams: 125 / 16 });
        expect(gramsOf('8 oz', flour)).toEqual({ grams: 8 * 28.35 });
        expect(gramsOf('1 lb', flour)).toEqual({ grams: 453.6 });
        expect(gramsOf('3 cloves', garlic)).toEqual({ grams: 9 });
        expect(gramsOf('2', garlic)).toEqual({ grams: 6 });
        expect(gramsOf('1 (14.5 oz) can', tomatoes)).toEqual({ grams: 14.5 * 28.35 });
        expect(gramsOf('2 cans', tomatoes)).toEqual({ grams: 822 });
        expect(gramsOf('1 fl oz', byName('milk')!)).toEqual({ grams: 244 / 8 });
    });

    it('says why an amount cannot be counted', () => {
        expect(gramsOf('to taste', flour)).toEqual({ problem: 'no amount' });
        expect(gramsOf('', flour)).toEqual({ problem: 'no amount' });
        expect(gramsOf('3 handfuls', flour)).toEqual({ problem: 'unknown unit' });
        expect(gramsOf('2 slices', flour)).toEqual({ problem: 'unknown unit' });
    });
});

describe('recipes', () => {
    it('adds up per serving and lists what it could not count', () => {
        const r = recipeNutrition(
            [
                { name: 'all-purpose flour', quantity: '2 cups' },
                { name: 'butter', quantity: '1 stick' },
                { name: 'salt', quantity: '1 tsp' },
                { name: 'warm water', quantity: '1 cup' },
                { name: 'pepper', quantity: 'to taste' },
                { name: 'unobtainium', quantity: '1 cup' },
            ],
            4,
            FOODS,
            new Map(),
        );
        expect(r.servings).toBe(4);
        expect(r.counted).toBe(4);
        expect(Math.round(r.total.kcal)).toBe(Math.round(364 * 2.5 + 717 * 1.13));
        expect(r.perServing.sodium).toBeCloseTo((2 * 2.5 + 643 * 1.13 + (38758 * 292) / 48 / 100) / 4, 5);
        expect(r.ingredients.find((i) => i.name === 'pepper')?.problem).toBe('no amount');
        expect(r.ingredients.find((i) => i.name === 'unobtainium')?.problem).toBe('not found');
    });

    it("prefers the household's own match, by exact name", () => {
        const own: Food = { key: 'fdc:1', label: 'Unobtainium, raw', per100: { ...FOODS[0].per100, kcal: 100 }, grams: { cup: 100 } };
        const r = recipeNutrition([{ name: 'Unobtainium', quantity: '1 cup' }], null, FOODS, new Map([['unobtainium', own]]));
        expect(r.total.kcal).toBe(100);
        expect(r.ingredients[0].source).toBe('usda');
        expect(r.servings).toBeNull();
        const left = recipeNutrition([{ name: 'Butter', quantity: '1 cup' }], null, FOODS, new Map([['butter', null]]));
        expect(left.ingredients[0].problem).toBe('left out');
        expect(left.total.kcal).toBe(0);
    });

    it('reads the amount from the name when the quantity is empty', () => {
        const r = recipeNutrition([{ name: '2 eggs', quantity: '' }], 1, FOODS, new Map());
        expect(r.total.kcal).toBe(143);
    });
});

describe('labels', () => {
    it('gives % Daily Value', () => {
        expect(percentDV('sodium', 1150)).toBe(50);
        expect(percentDV('kcal', 500)).toBe(25);
        expect(percentDV('sugar', 50)).toBeNull();
    });

    it('rounds like a label', () => {
        expect(formatAmount('kcal', 523)).toBe('520');
        expect(formatAmount('kcal', 42)).toBe('40');
        expect(formatAmount('sodium', 1846)).toBe('1,850 mg');
        expect(formatAmount('fat', 12.4)).toBe('12 g');
        expect(formatAmount('fiber', 0.44)).toBe('0.4 g');
    });
});

describe('USDA', () => {
    it('reads nutrients and portions from FoodData Central', () => {
        const fdc = {
            fdcId: 1,
            description: 'Kale, raw',
            foodNutrients: [
                { nutrientNumber: '208', value: 35 },
                { nutrient: { number: '203' }, amount: 2.9 },
                { nutrientNumber: '307', value: 53 },
            ],
            foodPortions: [
                { gramWeight: 21, amount: 1, measureUnit: { name: 'cup' }, modifier: 'chopped' },
                { gramWeight: 35, amount: 1, measureUnit: { name: 'undetermined' }, modifier: 'leaf' },
            ],
        };
        expect(fdcNutrition(fdc)).toMatchObject({ kcal: 35, protein: 2.9, sodium: 53, fat: 0 });
        expect(fdcGrams(fdc)).toEqual({ cup: 21 });
    });

    it('searches the food, not the preparation', () => {
        expect(usdaQuery('2 cups finely chopped fresh kale')).toBe('kale');
        expect(usdaQuery('Dragon fruit (pitaya), cubed')).toBe('dragon fruit');
    });
});

describe('choosing a USDA result', () => {
    it('prefers the food itself, raw, with weights', () => {
        const results = [
            { description: 'Soup, kale and white bean, canned', dataType: 'SR Legacy' },
            { description: 'Babyfood, kale', dataType: 'SR Legacy' },
            { description: 'Kale, raw', dataType: 'Foundation' },
            { description: 'Kale, raw', dataType: 'SR Legacy' },
        ];
        expect(bestFdcMatch('chopped kale', results)).toBe(results[3]);
        expect(bestFdcMatch('dragon fruit', results)).toBeNull();
    });
});

describe('flags from the numbers', () => {
    const person = { personId: 'p1', name: 'Ana', diets: ['low_sodium'], allergies: [], avoid: [], conditions: ['high_blood_pressure', 'diabetes'] };
    const serving = { ...FOODS[0].per100, kcal: 600, carbs: 70, fiber: 5, sodium: 1150, satFat: 2, potassium: 300 };

    it('names every reason once per nutrient', () => {
        const flags = nutritionFlags(person, serving);
        expect(flags.map((f) => f.why)).toEqual([
            'Low-sodium, high blood pressure: 1,150 mg sodium a serving (50% of a day)',
            'Diabetes: 70 g carbohydrate a serving (25% of a day)',
        ]);
        expect(flags[0].severity).toBe('limit');
        expect(flags[1].severity).toBe('watch');
        expect(flags.every((f) => f.ingredient === 'Per serving' && f.tag === null)).toBe(true);
    });

    it('stays quiet under the limits or without a serving size', () => {
        expect(nutritionFlags(person, { ...serving, sodium: 500, carbs: 40 })).toEqual([]);
        expect(nutritionFlags(person, null)).toEqual([]);
        expect(nutritionFlags({ ...person, diets: ['low_carb'], conditions: [] }, { ...serving, carbs: 24, fiber: 5 })).toEqual([]);
    });
});

describe('the meal plan', () => {
    it('adds one serving of each recipe per day and averages the days', () => {
        const ingredients = new Map([
            ['r1', [{ name: 'butter', quantity: '1 stick' }]],
            ['r2', [{ name: 'egg', quantity: '4' }]],
        ]);
        const servings = new Map<string, number | null>([['r1', 2], ['r2', 2], ['r3', null]]);
        const plan = planNutrition(
            [
                { day: '2026-12-06', recipe_id: 'r1' },
                { day: '2026-12-06', recipe_id: 'r2' },
                { day: '2026-12-06', recipe_id: null },
                { day: '2026-12-07', recipe_id: 'r2' },
                { day: '2026-12-07', recipe_id: 'r3' },
                { day: '2026-12-08', recipe_id: null },
            ],
            ingredients,
            servings,
            { foods: FOODS, matches: new Map() },
        );
        const sunday = plan.byDay.get('2026-12-06')!;
        expect(sunday.counted).toBe(2);
        expect(sunday.uncounted).toBe(1);
        expect(sunday.total.kcal).toBeCloseTo((717 * 1.13) / 2 + 143, 5);
        expect(plan.byDay.get('2026-12-07')).toMatchObject({ counted: 1, uncounted: 1 });
        expect(plan.days).toBe(2);
        expect(plan.average!.kcal).toBeCloseTo(((717 * 1.13) / 2 + 143 + 143) / 2, 5);
    });
});
