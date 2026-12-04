import { describe, expect, it } from 'vitest';
import { FOODS } from '../nutrition/foods';
import { cookableNow, fillSlots, healthScore, rankSuggestions, suggest, type Candidate, type SuggestContext } from './suggestMath';
import { TYPICAL_CENTS_PER_100G } from './typicalPrices';

const book = (id: string, title: string, ingredients: [string, string][], servings: number | null = 4, course: string | null = 'main_course'): Candidate => ({
    key: `book:${id}`,
    source: 'book',
    id,
    title,
    course,
    servings,
    servingsAssumed: false,
    ingredients: ingredients.map(([name, quantity]) => ({ name, quantity })),
    photoUrl: null,
});

const ctx = (patch: Partial<SuggestContext> = {}): SuggestContext => ({
    foods: FOODS,
    matches: new Map(),
    typical: TYPICAL_CENTS_PER_100G,
    pantry: [],
    prices: new Map(),
    sales: [],
    harvest: [],
    eating: [],
    recent: new Set(),
    today: '2026-12-03',
    ...patch,
});

const beans = book('r1', 'Black bean tacos', [
    ['black beans', '2 cans'],
    ['corn tortillas', '8'],
    ['onion', '1'],
    ['salt', 'to taste'],
]);
const steak = book('r2', 'Steak frites', [
    ['ribeye', '2 lb'],
    ['potatoes', '2 lb'],
    ['butter', '1 stick'],
]);

describe('prices', () => {
    it('has a typical price for every built-in food', () => {
        for (const f of FOODS) expect(TYPICAL_CENTS_PER_100G[f.key], f.label).toBeGreaterThan(0);
    });

    it('costs what is still to buy, per serving', () => {
        const s = suggest(beans, ctx())!;
        // 2 cans of beans (510 g × 25¢), 8 tortillas (208 g × 50¢), an onion (110 g × 30¢), over 4 servings
        expect(s.costPerServing).toBe(Math.round((510 * 0.25 + 208 * 0.5 + 110 * 0.3) / 4));
        expect(s.costEstimated).toBe(true);
        expect(s.reasons[0]).toMatch(/^About \$\d+\.\d\d a serving$/);
    });

    it("prefers the household's own price, scaled to the amount used", () => {
        const s = suggest(beans, ctx({ prices: new Map([['black bean', { quantity: '1 can', cents: 99 }]]) }))!;
        const typicalRest = 208 * 0.5 + 110 * 0.3;
        expect(s.costPerServing).toBe(Math.round((2 * 99 + typicalRest) / 4));
    });

    it('takes the sale off', () => {
        const sale = { itemKey: 'black bean', name: 'Black beans', saleCents: 50, regularCents: 100, store: 'Kroger' };
        const s = suggest(beans, ctx({ sales: [sale] }))!;
        expect(s.costPerServing).toBe(Math.round((510 * 0.25 * 0.5 + 208 * 0.5 + 110 * 0.3) / 4));
        expect(s.reasons).toContain('Black beans on sale at Kroger');
    });
});

describe('the pantry and garden', () => {
    it('counts what is in stock as paid for and says what expires soon', () => {
        const s = suggest(
            beans,
            ctx({
                pantry: [
                    { name: 'Black beans', quantity: 3, expiresOn: null },
                    { name: 'Yellow onion', quantity: 2, expiresOn: '2026-12-05' },
                    { name: 'Salt', quantity: 1, expiresOn: null },
                ],
            }),
        )!;
        expect(s.fromPantry).toEqual(['black beans', 'onion']);
        expect(s.expiring).toEqual(['onion']);
        expect(s.costPerServing).toBe(Math.round((208 * 0.5) / 4));
        expect(s.reasons).toContain('Uses up onion before it expires');
    });

    it("leaves out empty pantry items and counts the garden's harvest", () => {
        const s = suggest(
            book('r3', 'Kale salad', [['kale', '1 bunch'], ['lemon juice', '2 tbsp']]),
            ctx({ pantry: [{ name: 'Lemon juice', quantity: 0, expiresOn: null }], harvest: ['Kale'] }),
        )!;
        expect(s.fromPantry).toEqual([]);
        expect(s.fromGarden).toEqual(['Kale']);
        expect(s.reasons).toContain('kale from the garden');
    });
});

describe('ranking', () => {
    const ana = { personId: 'p2', name: 'Ana', diets: ['vegetarian'], allergies: [], avoid: [], conditions: [] };

    it('leaves out recipes that do not suit someone eating', () => {
        expect(suggest(steak, ctx({ eating: [ana] }))).toBeNull();
        expect(suggest(beans, ctx({ eating: [ana] }))?.fit).toBe('fits');
    });

    it('ranks cheap, wholesome food over dear, rich food, and varies the week', () => {
        expect(rankSuggestions([steak, beans], ctx()).map((s) => s.candidate.id)).toEqual(['r1', 'r2']);
        expect(rankSuggestions([steak, beans], ctx({ recent: new Set(['r1']) })).map((s) => s.candidate.id)).toEqual(['r2', 'r1']);
    });

    it('matches the meal', () => {
        const oats = book('r4', 'Overnight oats', [['rolled oats', '1 cup']], 2, 'breakfast');
        expect(rankSuggestions([beans, oats], ctx(), 'breakfast').map((s) => s.candidate.id)).toEqual(['r4']);
        expect(rankSuggestions([beans, oats], ctx(), 'dinner').map((s) => s.candidate.id)).toEqual(['r1']);
    });

    it('scores nutrition from fiber, protein, sodium and saturated fat', () => {
        const base = { kcal: 500, protein: 30, carbs: 50, fiber: 8, sugar: 5, fat: 15, satFat: 3, sodium: 400, potassium: 600 };
        expect(healthScore(base)).toBeCloseTo(0.85, 5);
        expect(healthScore({ ...base, sodium: 1800, satFat: 16 })).toBeCloseTo(0.4, 5);
    });

    it('fills slots without repeats, from the book only', () => {
        const library: Candidate = { ...beans, key: 'library:9', source: 'library', id: '9', servings: null, servingsAssumed: true };
        const ranked = rankSuggestions([library, beans, steak], ctx(), 'dinner');
        const plan = fillSlots(
            [
                { day: '2026-12-03', meal: 'dinner' },
                { day: '2026-12-04', meal: 'dinner' },
                { day: '2026-12-05', meal: 'dinner' },
            ],
            { breakfast: [], lunch: [], dinner: ranked, snack: [] },
            new Set(),
        );
        expect(plan.map((p) => p.suggestion.candidate.key)).toEqual(['book:r1', 'book:r2']);
    });

    it('uses recipes already planned only once the rest run out', () => {
        const ranked = rankSuggestions([beans, steak], ctx(), 'dinner');
        const slots = [
            { day: '2026-12-03', meal: 'dinner' as const },
            { day: '2026-12-04', meal: 'dinner' as const },
            { day: '2026-12-05', meal: 'dinner' as const },
        ];
        const plan = fillSlots(slots, { breakfast: [], lunch: [], dinner: ranked, snack: [] }, new Set([beans.id]));
        expect(plan.map((p) => p.suggestion.candidate.id)).toEqual([steak.id, beans.id]);
    });
});

describe('what can be made right now', () => {
    const pantry = [
        { name: 'Black beans', quantity: 3, expiresOn: null },
        { name: 'Corn tortillas', quantity: 12, expiresOn: null },
        { name: 'Yellow onion', quantity: 2, expiresOn: null },
        { name: 'Potatoes', quantity: 5, expiresOn: '2026-12-05' },
    ];

    it('lists what is missing, leaving out staples like salt', () => {
        const s = suggest(beans, ctx({ pantry: pantry.slice(1) }))!;
        expect(s.missing).toEqual(['black beans']);
        expect(suggest(beans, ctx({ pantry }))!.missing).toEqual([]);
    });

    it('puts ready recipes first, then fewest missing, and leaves out the rest', () => {
        const pasta = book('r4', 'Pasta', [['spaghetti', '1 lb'], ['parmesan', '1 cup'], ['garlic', '3 cloves'], ['basil', '1 cup']]);
        const all = rankSuggestions([steak, beans, pasta], ctx({ pantry }));
        const now = cookableNow(all, 2);
        expect(now.map((s) => s.candidate.title)).toEqual(['Black bean tacos', 'Steak frites']);
        expect(now[1].missing).toEqual(['ribeye', 'butter']);
        expect(cookableNow(all, 0).map((s) => s.candidate.title)).toEqual(['Black bean tacos']);
    });

    it('breaks ties by what uses up food about to expire', () => {
        const hash = book('r5', 'Hash browns', [['potatoes', '2 lb'], ['butter', '2 tbsp']]);
        const quesadilla = book('r6', 'Quesadillas', [['corn tortillas', '8'], ['cheddar', '2 cups']]);
        const now = cookableNow(rankSuggestions([quesadilla, hash], ctx({ pantry })), 1);
        expect(now.map((s) => s.candidate.title)).toEqual(['Hash browns', 'Quesadillas']);
    });
});
