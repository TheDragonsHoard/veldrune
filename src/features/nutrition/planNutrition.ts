import { addNutrition, emptyNutrition, recipeNutrition, scaleNutrition, type Food, type NamedFood, type Nutrition } from './nutritionMath';

export interface PlanNutrition {
    /** One serving of each counted recipe that day. */
    byDay: Map<string, { total: Nutrition; counted: number; uncounted: number }>;
    /** The average over days with anything counted. */
    average: Nutrition | null;
    days: number;
    /** Per serving of each counted recipe, for flags. */
    perRecipe: Map<string, Nutrition | null>;
}

/**
 * Nutrition for planned meals: one serving of each recipe per day. Recipes
 * without a serving count, and notes like "Takeout", aren't counted.
 */
export function planNutrition(
    meals: { day: string; recipe_id: string | null }[],
    ingredients: Map<string, { name: string; quantity: string | null }[]>,
    servings: Map<string, number | null>,
    data: { foods: NamedFood[]; matches: Map<string, Food | null> },
): PlanNutrition {
    const perRecipe = new Map<string, Nutrition | null>();
    const byDay = new Map<string, { total: Nutrition; counted: number; uncounted: number }>();
    for (const m of meals) {
        const day = byDay.get(m.day) ?? { total: emptyNutrition(), counted: 0, uncounted: 0 };
        byDay.set(m.day, day);
        if (!m.recipe_id) {
            day.uncounted += 1;
            continue;
        }
        if (!perRecipe.has(m.recipe_id)) {
            const s = servings.get(m.recipe_id) ?? null;
            const ings = ingredients.get(m.recipe_id) ?? [];
            const n = s && ings.length ? recipeNutrition(ings, s, data.foods, data.matches) : null;
            perRecipe.set(m.recipe_id, n && n.counted > 0 ? n.perServing : null);
        }
        const n = perRecipe.get(m.recipe_id);
        if (n) {
            day.total = addNutrition(day.total, n);
            day.counted += 1;
        } else {
            day.uncounted += 1;
        }
    }
    const counted = [...byDay.values()].filter((d) => d.counted > 0);
    const average = counted.length ? scaleNutrition(counted.reduce((sum, d) => addNutrition(sum, d.total), emptyNutrition()), 1 / counted.length) : null;
    return { byDay, average, days: counted.length, perRecipe };
}
