import { describe, expect, it } from 'vitest';
import type { Profile } from '../rules';
import {
    suggestFoods,
    swapSuggestion,
    weekAverages,
    type SuggestionEntry,
} from './suggestFoods';

function profile(overrides: Partial<Profile> = {}): Profile {
    return {
        personId: 'p1',
        name: 'Ana',
        diets: [],
        allergies: [],
        avoid: [],
        conditions: [],
        custom: [],
        ...overrides,
    };
}

function entry(overrides: Partial<SuggestionEntry> = {}): SuggestionEntry {
    return {
        day: '2026-12-07',
        meal: 'breakfast',
        description: 'Oatmeal',
        brand: null,
        amount: 1,
        unit: 'cup',
        source: 'usda',
        fdcId: 1,
        customFoodId: null,
        customRecipeId: null,
        values: { kcal: 150, protein: 5, fiber: 4 },
        ...overrides,
    };
}

/** Five days, one food each, so the week has a shape. */
function week(): SuggestionEntry[] {
    return [
        entry({ day: '2026-12-07', description: 'Oatmeal', values: { kcal: 150, protein: 5, fiber: 4 } }),
        entry({ day: '2026-12-08', description: 'Oatmeal', values: { kcal: 150, protein: 5, fiber: 4 } }),
        entry({ day: '2026-12-09', description: 'Greek yogurt', values: { kcal: 120, protein: 18, fiber: 0 } }),
        entry({ day: '2026-12-10', description: 'Toast', values: { kcal: 90, protein: 3, fiber: 1 } }),
        entry({ day: '2026-12-11', description: 'Chicken breast', meal: 'dinner', values: { kcal: 210, protein: 39, fiber: 0 } }),
    ];
}

describe('weekAverages', () => {
    it('averages over the days logged, not over the entries', () => {
        const averages = weekAverages(week());
        expect(averages.daysLogged).toBe(5);
        expect(averages.entries).toBe(5);
        expect(averages.perDay.protein).toBeCloseTo((5 + 5 + 18 + 3 + 39) / 5, 5);
    });

    it('reports a nutrient nobody logged as unknown, not as zero', () => {
        const averages = weekAverages([entry({ values: { kcal: 100, protein: null, fiber: null } })]);
        expect(averages.perDay.protein).toBeNull();
        expect(averages.perDay.fiber).toBeNull();
    });
});

describe('suggestFoods', () => {
    it('waits for a week before saying anything', () => {
        expect(suggestFoods({ entries: week().slice(0, 2), profile: profile() })).toEqual([]);
    });

    it('never suggests a food that conflicts with an allergy', () => {
        const entries = [
            ...week(),
            entry({ day: '2026-12-12', description: 'Peanut butter toast', values: { kcal: 200, protein: 8, fiber: 2 } }),
        ];
        const suggestions = suggestFoods({ entries, profile: profile({ allergies: ['peanut'] }) });
        expect(suggestions.some((suggestion) => /peanut/i.test(suggestion.description))).toBe(false);
    });

    it('drops a food the person asked to avoid', () => {
        const entries = week();
        const suggestions = suggestFoods({ entries, profile: profile({ avoid: ['yogurt'] }) });
        expect(suggestions.some((suggestion) => /yogurt/i.test(suggestion.description))).toBe(false);
    });

    it('picks the protein-heavy food when the week is under the person’s own protein target', () => {
        const suggestions = suggestFoods({
            entries: week(),
            profile: profile(),
            targets: { proteinG: 100, fiberG: null },
            limit: 1,
        });
        expect(suggestions).toHaveLength(1);
        expect(suggestions[0].description).toBe('Chicken breast');
        expect(suggestions[0].reasons[0]).toBe('39 g of protein a serving');
    });

    it('picks the fiber-heavy food when the week is under the fiber target', () => {
        const suggestions = suggestFoods({
            entries: week(),
            profile: profile(),
            targets: { proteinG: null, fiberG: 30 },
            limit: 1,
        });
        expect(suggestions[0].description).toBe('Oatmeal');
        expect(suggestions[0].reasons.join(' ')).toContain('fiber');
    });

    it('invents no gap when the person hid their targets: a missed meal is the reason instead', () => {
        // lunch never logged, so the foods logged at other meals stay quiet
        const entries = week();
        const suggestions = suggestFoods({ entries, profile: profile(), targets: null });
        for (const suggestion of suggestions) {
            expect(suggestion.reasons.join(' ')).not.toMatch(/of your target|\bgoal\b/i);
            expect(suggestion.reasons.some((reason) => /protein a serving|fiber a serving/.test(reason))).toBe(false);
        }
    });

    it('offers at most two, best first', () => {
        const suggestions = suggestFoods({ entries: week(), profile: profile(), targets: { proteinG: 100, fiberG: 30 } });
        expect(suggestions.length).toBeLessThanOrEqual(2);
        expect(suggestions[0].score).toBeGreaterThanOrEqual(suggestions[1]?.score ?? 0);
    });

    it('keeps one suggestion per food, whatever the case', () => {
        const entries = [
            ...week(),
            entry({ day: '2026-12-12', description: 'oatmeal', values: { kcal: 150, protein: 5, fiber: 4 } }),
        ];
        const suggestions = suggestFoods({
            entries,
            profile: profile(),
            targets: { proteinG: 100, fiberG: 30 },
            limit: 10,
        });
        const names = suggestions.map((suggestion) => suggestion.description.toLowerCase());
        expect(new Set(names).size).toBe(names.length);
    });

    it('says a food fits the person’s diet only once it has another reason', () => {
        const suggestions = suggestFoods({
            entries: week(),
            profile: profile({ diets: ['vegan'] }),
            targets: { proteinG: 100, fiberG: 30 },
            limit: 10,
        });
        expect(suggestions.some((suggestion) => suggestion.reasons.includes('Fits Vegan'))).toBe(true);
    });
});

describe('swapSuggestion', () => {
    const riceWeek: SuggestionEntry[] = [
        entry({ day: '2026-12-07', meal: 'dinner', description: 'White rice', unit: 'cup', values: { kcal: 200, protein: 4, fiber: 1 } }),
        entry({ day: '2026-12-08', meal: 'dinner', description: 'Brown rice', unit: 'cup', values: { kcal: 220, protein: 5, fiber: 4 } }),
        entry({ day: '2026-12-09', meal: 'dinner', description: 'Oatmeal', unit: 'cup', values: { kcal: 150, protein: 5, fiber: 4 } }),
    ];

    it('quotes the gain from the person’s own two rows', () => {
        const swap = swapSuggestion(riceWeek, profile());
        expect(swap).not.toBeNull();
        expect(swap?.line).toBe('Swap White rice for Brown rice: about 3 g more fiber');
    });

    it('says nothing when only one half is in the log', () => {
        expect(swapSuggestion(riceWeek.filter((row) => row.description !== 'Brown rice'), profile())).toBeNull();
    });

    it('says nothing when the amounts are in different units', () => {
        const mixed = riceWeek.map((row) =>
            row.description === 'Brown rice' ? { ...row, unit: 'bowl' } : row,
        );
        expect(swapSuggestion(mixed, profile())).toBeNull();
    });

    it('never swaps towards something that conflicts', () => {
        const bread: SuggestionEntry[] = [
            entry({ day: '2026-12-07', description: 'White bread', unit: 'slice', values: { kcal: 70, protein: 2, fiber: 1 } }),
            entry({ day: '2026-12-08', description: 'Whole wheat bread', unit: 'slice', values: { kcal: 80, protein: 4, fiber: 3 } }),
            entry({ day: '2026-12-09', description: 'Oatmeal', unit: 'cup', values: { kcal: 150, protein: 5, fiber: 4 } }),
        ];
        // No allergy: the swap is offered
        expect(swapSuggestion(bread, profile())?.line).toContain('about 2 g more fiber');
        // A wheat allergy: it is never offered, even though the numbers favour it
        expect(swapSuggestion(bread, profile({ allergies: ['wheat'] }))).toBeNull();
    });
});
