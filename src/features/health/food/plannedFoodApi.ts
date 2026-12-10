import { useCallback, useMemo } from 'react';
import { useAsyncData } from '../../../lib/useAsyncData';
import { useMeals } from '../../meals/mealsApi';
import { fetchRecipeIngredients, type RecipeIngredient } from '../../kitchen/kitchenApi';
import { useRecipeRows } from '../../kitchen/useRecipeRows';
import { useNutritionData } from '../../nutrition/nutritionApi';
import { recipeNutrition, type Nutrition } from '../../nutrition/nutritionMath';
import { plannedChoices, type PlannedChoice } from './plannedFood';

const NO_INGREDIENTS: RecipeIngredient[] = [];

/**
 * The day's planned meals, ready to log (Dec 10, 2026).
 *
 * Reads the plan for that one day, then works out each planned recipe's
 * per-serving numbers the way the recipe book does. Only the recipes that are
 * actually planned are worked out (their ingredients, plus the household's
 * USDA matches), so opening the food log doesn't load the whole book. A recipe
 * with no serving count, or one the table can't weigh, simply has no numbers.
 */
export function usePlannedChoices(householdId: string, day: string): { choices: PlannedChoice[]; loading: boolean } {
    const { meals, loading: mealsLoading } = useMeals(householdId, day, day);

    const recipeIds = useMemo(() => {
        const ids = new Set<string>();
        for (const meal of meals) if (meal.recipe_id) ids.add(meal.recipe_id);
        return [...ids].sort();
    }, [meals]);
    const key = recipeIds.join(',');
    const enabled = recipeIds.length > 0;

    const loadIngredients = useCallback(() => fetchRecipeIngredients(recipeIds), [recipeIds]);
    const ingredients = useAsyncData(['plan-ingredients', key], loadIngredients, undefined, {
        staleTime: 5 * 60_000,
        enabled,
    });

    const { recipes } = useRecipeRows(householdId);
    const nutritionData = useNutritionData(householdId, enabled);

    const perServing = useMemo(() => {
        const map = new Map<string, Nutrition>();
        if (!nutritionData) return map;
        const byRecipe = new Map<string, RecipeIngredient[]>();
        for (const ingredient of ingredients.data ?? NO_INGREDIENTS) {
            const list = byRecipe.get(ingredient.recipe_id) ?? [];
            list.push(ingredient);
            byRecipe.set(ingredient.recipe_id, list);
        }
        const wanted = new Set(recipeIds);
        for (const recipe of recipes) {
            if (!wanted.has(recipe.id) || !recipe.servings) continue;
            const list = byRecipe.get(recipe.id);
            if (!list || list.length === 0) continue;
            const result = recipeNutrition(list, recipe.servings, nutritionData.foods, nutritionData.matches);
            if (result.counted > 0) map.set(recipe.id, result.perServing);
        }
        return map;
    }, [nutritionData, ingredients.data, recipes, recipeIds]);

    const choices = useMemo(() => plannedChoices(meals, perServing), [meals, perServing]);

    return { choices, loading: mealsLoading || (enabled && ingredients.loading) };
}
