import { useCallback, useEffect, useMemo, useState } from 'react';
import { getErrorMessage } from '../../lib/auth';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { fetchStores, type Store } from '../shopping/shoppingApi';
import {
    fetchRecipeIngredients,
    fetchRecipes,
    type Recipe,
    type RecipeIngredient,
} from './kitchenApi';

export function useRecipes(householdId: string) {
    const [recipes, setRecipes] = useState<Recipe[]>([]);
    const [ingredients, setIngredients] = useState<RecipeIngredient[]>([]);
    const [stores, setStores] = useState<Store[]>([]);
    const [myPersonId, setMyPersonId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        try {
            const [list, storeList, me] = await Promise.all([
                fetchRecipes(householdId),
                fetchStores(householdId),
                fetchMyPersonId(),
            ]);
            const ings = await fetchRecipeIngredients(list.map((r) => r.id));

            setRecipes(list);
            setIngredients(ings);
            setStores(storeList);
            setMyPersonId(me);
            setError(null);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [householdId]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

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

    return { recipes, stores, myPersonId, loading, error, refresh, ingredientsByRecipe };
}
