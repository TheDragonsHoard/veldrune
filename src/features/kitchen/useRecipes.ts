import { useCallback, useMemo } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { fetchStores, type Store } from '../shopping/shoppingApi';
import {
    fetchRecipeIngredients,
    fetchRecipes,
    type Recipe,
    type RecipeIngredient,
} from './kitchenApi';

const NO_RECIPES: Recipe[] = [];
const NO_INGREDIENTS: RecipeIngredient[] = [];
const NO_STORES: Store[] = [];

export function useRecipes(householdId: string) {
    const load = useCallback(async () => {
        const [recipes, stores, myPersonId] = await Promise.all([
            fetchRecipes(householdId),
            fetchStores(householdId),
            fetchMyPersonId(),
        ]);
        const ingredients = await fetchRecipeIngredients(recipes.map((r) => r.id));
        return { recipes, ingredients, stores, myPersonId };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(load);
    const ingredients = data?.ingredients ?? NO_INGREDIENTS;

    /** Ingredients grouped by recipe, already in their recipe order. */
    const ingredientsByRecipe = useMemo(() => {
        const map = new Map<string, RecipeIngredient[]>();
        for (const ing of ingredients) {
            const list = map.get(ing.recipe_id) ?? [];
            list.push(ing);
            map.set(ing.recipe_id, list);
        }
        return map;
    }, [ingredients]);

    return {
        recipes: data?.recipes ?? NO_RECIPES,
        stores: data?.stores ?? NO_STORES,
        myPersonId: data?.myPersonId ?? null,
        loading,
        error,
        refresh,
        ingredientsByRecipe,
    };
}
