import type { PlannedMeal } from '../../meals/mealMath';
import type { Nutrition } from '../../nutrition/nutritionMath';
import { emptyValues, type MealKey, type Values } from './foodMath';

/**
 * What the meal plan already knows, offered to the food log (Dec 10, 2026).
 *
 * The plan says what the household is cooking; the journal says what someone
 * ate. This turns today's planned meals into picks, with the recipe's own
 * per-serving numbers where they can be worked out, so logging dinner is one
 * tap instead of typing the name again. A plan entry is often just words
 * ("Leftovers", "Takeout"), which log as they were written and are counted as
 * nothing — the journal never invents figures.
 */

/** The nutrients a recipe's nutrition shares with the journal's values. */
const SHARED = ['kcal', 'protein', 'carbs', 'fiber', 'sugar', 'fat', 'satFat', 'sodium', 'potassium'] as const;

export interface PlannedChoice {
    /** The meal_plan row. */
    id: string;
    meal: MealKey;
    title: string;
    notes: string | null;
    recipeId: string | null;
    /** Per serving, when the recipe says what it serves and the numbers are known. */
    values: Values | null;
}

/** A recipe's per-serving nutrition as an entry's values, rounded like the journal. */
export function valuesFromNutrition(nutrition: Nutrition): Values {
    const values = emptyValues();
    for (const key of SHARED) {
        const amount = nutrition[key];
        values[key] = Number.isFinite(amount) ? Math.round(amount * 10) / 10 : null;
    }
    return values;
}

/**
 * The day's planned meals as things to log, in the order the plan lists them.
 * `perServing` is what the recipe book worked out; a recipe missing from it
 * (no serving count, or ingredients the table doesn't know) has no numbers.
 */
export function plannedChoices(meals: PlannedMeal[], perServing: Map<string, Nutrition>): PlannedChoice[] {
    return meals.map((meal) => {
        const nutrition = meal.recipe_id ? perServing.get(meal.recipe_id) : undefined;
        return {
            id: meal.id,
            meal: meal.meal,
            title: meal.title,
            notes: meal.notes,
            recipeId: meal.recipe_id,
            values: nutrition ? valuesFromNutrition(nutrition) : null,
        };
    });
}

/**
 * How a planned meal is logged: a recipe's serving, or the words that were
 * planned. Both are `source: 'recipe'` only when a recipe stands behind them.
 */
export function plannedSource(choice: PlannedChoice): 'recipe' | 'manual' {
    return choice.recipeId ? 'recipe' : 'manual';
}
