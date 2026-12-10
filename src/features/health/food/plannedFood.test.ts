import { describe, expect, it } from 'vitest';
import { emptyNutrition, type Nutrition } from '../../nutrition/nutritionMath';
import type { PlannedMeal } from '../../meals/mealMath';
import { plannedChoices, plannedSource, valuesFromNutrition } from './plannedFood';

function meal(over: Partial<PlannedMeal>): PlannedMeal {
    return {
        id: 'm1',
        day: '2026-12-10',
        meal: 'dinner',
        recipe_id: null,
        title: 'Braised short ribs',
        notes: null,
        created_at: '2026-12-09T00:00:00Z',
        ...over,
    };
}

function nutrition(over: Partial<Nutrition>): Nutrition {
    return { ...emptyNutrition(), ...over };
}

describe('valuesFromNutrition', () => {
    it('copies the nutrients the journal keeps, rounded to a tenth', () => {
        const values = valuesFromNutrition(nutrition({ kcal: 412.44, protein: 31.06, sodium: 610, potassium: 702.15 }));
        expect(values.kcal).toBe(412.4);
        expect(values.protein).toBe(31.1);
        expect(values.sodium).toBe(610);
        expect(values.potassium).toBe(702.2);
    });

    it('leaves the nutrients a recipe does not carry alone', () => {
        const values = valuesFromNutrition(nutrition({ kcal: 200 }));
        expect(values.vitaminC).toBeNull();
        expect(values.cholesterol).toBeNull();
    });
});

describe('plannedChoices', () => {
    const perServing = new Map<string, Nutrition>([['r1', nutrition({ kcal: 420, protein: 30 })]]);

    it("keeps the plan's order and its slot", () => {
        const choices = plannedChoices(
            [meal({ id: 'a', meal: 'breakfast', title: 'Pancakes' }), meal({ id: 'b', meal: 'dinner' })],
            perServing,
        );
        expect(choices.map((c) => c.id)).toEqual(['a', 'b']);
        expect(choices[0].meal).toBe('breakfast');
    });

    it("takes a recipe's per-serving numbers", () => {
        const [choice] = plannedChoices([meal({ recipe_id: 'r1' })], perServing);
        expect(choice.values?.kcal).toBe(420);
        expect(choice.values?.protein).toBe(30);
        expect(choice.recipeId).toBe('r1');
    });

    it('counts nothing for a recipe the book could not work out', () => {
        const [choice] = plannedChoices([meal({ recipe_id: 'r2' })], perServing);
        expect(choice.values).toBeNull();
        expect(choice.recipeId).toBe('r2');
    });

    it('counts nothing for words planned instead of a recipe', () => {
        const [choice] = plannedChoices([meal({ title: 'Takeout', notes: 'Thai place' })], perServing);
        expect(choice.values).toBeNull();
        expect(choice.recipeId).toBeNull();
        expect(choice.title).toBe('Takeout');
        expect(choice.notes).toBe('Thai place');
    });
});

describe('plannedSource', () => {
    it("is a recipe's serving when a recipe stands behind it", () => {
        expect(plannedSource({ id: 'a', meal: 'dinner', title: 'Stew', notes: null, recipeId: 'r1', values: null })).toBe('recipe');
    });

    it('is typed in when the plan is just words', () => {
        expect(plannedSource({ id: 'a', meal: 'dinner', title: 'Leftovers', notes: null, recipeId: null, values: null })).toBe('manual');
    });
});
