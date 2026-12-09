import { describe, expect, it } from 'vitest';
import {
    averageOverLoggedDays,
    DAILY_VALUES,
    describeAmount,
    entrySummary,
    emptyValues,
    formatValue,
    groupByMeal,
    per100FromServing,
    percentDV,
    readTarget,
    recipePerServing,
    scalePer100,
    scaleServings,
    shiftDay,
    targetPercent,
    totalEntries,
    weekDays,
    weekStart,
    longDayLabel,
    type Values,
} from './foodMath';

const values = (over: Partial<Values> = {}): Values => ({ ...emptyValues(), ...over });

const oatEntry = { meal: 'breakfast' as const, values: values({ kcal: 300, protein: 10, sodium: 120 }) };
const lunchEntry = { meal: 'lunch' as const, values: values({ kcal: 500, protein: 30, sodium: 600, fiber: null }) };

describe('adding up a day', () => {
    it('sums what is known', () => {
        const { totals } = totalEntries([oatEntry, lunchEntry]);
        expect(totals.kcal).toBe(800);
        expect(totals.protein).toBe(40);
        expect(totals.sodium).toBe(720);
    });

    it('names a total as a floor when a food had no figure', () => {
        const { totals, partial } = totalEntries([oatEntry, lunchEntry]);
        expect(totals.fiber).toBe(0);
        expect(partial).toContain('fiber');
        expect(partial).not.toContain('kcal');
    });

    it('is empty, not broken, with nothing logged', () => {
        const { totals, partial } = totalEntries([]);
        expect(totals.kcal).toBe(0);
        expect(partial).toEqual([]);
    });
});

describe('the day in meal order', () => {
    it('lists meals as they happen, with their own totals', () => {
        const groups = groupByMeal([lunchEntry, oatEntry]);
        expect(groups.map((g) => g.meal)).toEqual(['breakfast', 'lunch', 'dinner', 'snack', 'other']);
        expect(groups[0].entries).toHaveLength(1);
        expect(groups[0].totals.totals.kcal).toBe(300);
        expect(groups[2].entries).toHaveLength(0);
    });

    it('uses the person’s own name for a custom meal', () => {
        const groups = groupByMeal([{ meal: 'other' as const, mealLabel: 'Second supper', values: values({ kcal: 200 }) }]);
        expect(groups[4].label).toBe('Second supper');
    });
});

describe('writing an amount and a line', () => {
    it('drops a trailing .0 and says the unit', () => {
        expect(describeAmount(1, 'cup')).toBe('1 cup');
        expect(describeAmount(1.5, 'servings')).toBe('1.5 servings');
        expect(describeAmount(2, ' ')).toBe('2 serving');
    });

    it('writes the line under a food', () => {
        expect(entrySummary({ ...oatEntry, description: 'Oats', amount: 1, unit: 'cup' })).toBe('Oats · 1 cup · 300 kcal');
    });

    it('says so when the calories were not counted', () => {
        expect(entrySummary({ description: 'Mystery', amount: 1, unit: 'bowl', meal: 'dinner', values: values() })).toMatch(
            /calories not counted/,
        );
    });
});

describe('figures and Daily Values', () => {
    it('formats with the nutrient’s own unit', () => {
        expect(formatValue('kcal', 1240)).toBe('1,240 kcal');
        expect(formatValue('protein', 16.89)).toBe('16.9 g');
        expect(formatValue('sodium', 720)).toBe('720 mg');
        expect(formatValue('kcal', null)).toBe('—');
    });

    it('gives a share of the Daily Value, and none for a nutrient without one', () => {
        expect(percentDV('kcal', 1000)).toBe(50);
        expect(percentDV('protein', 25)).toBe(50);
        expect(percentDV('sugar', 30)).toBeNull();
        expect(percentDV('kcal', null)).toBeNull();
        expect(DAILY_VALUES.sodium).toBe(2300);
    });

    it('says how full a target is, and nothing when there is no target', () => {
        expect(targetPercent(1500, 2000)).toBe(75);
        expect(targetPercent(1500, null)).toBeNull();
        expect(targetPercent(1500, 0)).toBeNull();
    });
});

describe('portions', () => {
    it('scales per-100 g values to the grams eaten', () => {
        const per100 = values({ kcal: 389, protein: 16.89 });
        const bowl = scalePer100(per100, 40.5);
        expect(bowl.kcal).toBe(157.55);
        expect(bowl.protein).toBe(6.84);
    });

    it('keeps an unknown figure unknown', () => {
        expect(scalePer100(values({ kcal: 100 }), 50).fiber).toBeNull();
    });

    it('turns a serving into per-100 g figures', () => {
        const per100 = per100FromServing(values({ kcal: 200 }), 40);
        expect(per100.kcal).toBe(500);
        expect(per100FromServing(values({ kcal: 200 }), null).kcal).toBeNull();
    });

    it('multiplies servings', () => {
        expect(scaleServings(values({ kcal: 120, protein: 4 }), 2.5).kcal).toBe(300);
    });
});

describe('a recipe’s nutrition', () => {
    const flour = { name: 'Flour', grams: 200, per100: values({ kcal: 364, protein: 10 }) };
    const water = { name: 'Water', grams: 100, per100: values({ kcal: 0, protein: 0 }) };

    it('adds its ingredients, then divides by the servings', () => {
        const perServing = recipePerServing([flour, water], 4);
        expect(perServing.kcal).toBe(182);
        expect(perServing.protein).toBe(5);
    });

    it('leaves a nutrient unknown when an ingredient had no figure for it', () => {
        expect(recipePerServing([flour], 2).fiber).toBeNull();
    });

    it('bows out rather than dividing by zero', () => {
        expect(recipePerServing([flour], 0).kcal).toBeNull();
    });
});

describe('days and weeks', () => {
    it('starts the week on Sunday, like the calendar and the meal plan', () => {
        expect(weekStart('2026-12-09')).toBe('2026-12-06');
        expect(weekStart('2026-12-06')).toBe('2026-12-06');
    });

    it('gives seven days and moves a day at a time', () => {
        expect(weekDays('2026-12-06')).toEqual([
            '2026-12-06',
            '2026-12-07',
            '2026-12-08',
            '2026-12-09',
            '2026-12-10',
            '2026-12-11',
            '2026-12-12',
        ]);
        expect(shiftDay('2026-12-09', -1)).toBe('2026-12-08');
        expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    });

    it('writes a day without moving it to another time zone', () => {
        expect(longDayLabel('2026-12-09')).toMatch(/Wednesday, December 9/);
    });
});

describe('a week’s average and a typed target', () => {
    it('averages only the days that had something', () => {
        const average = averageOverLoggedDays([
            { totals: { ...emptyValues(), kcal: 2000 } as Record<string, number>, logged: true },
            { totals: { ...emptyValues(), kcal: 1000 } as Record<string, number>, logged: true },
            { totals: { ...emptyValues(), kcal: 0 } as Record<string, number>, logged: false },
        ]);
        expect(average.kcal).toBe(1500);
    });

    it('treats a blank target as none, and keeps a real zero', () => {
        expect(readTarget('')).toBeNull();
        expect(readTarget('  ')).toBeNull();
        expect(readTarget('0')).toBe(0);
        expect(readTarget('nonsense')).toBeNull();
        expect(readTarget('2100')).toBe(2100);
    });
});
