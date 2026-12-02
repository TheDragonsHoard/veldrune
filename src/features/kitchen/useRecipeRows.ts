import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchRecipes, type Recipe } from './kitchenApi';

const NO_RECIPES: Recipe[] = [];

/**
 * Just the household's recipes, without the photos, ingredients and counts the
 * recipe book loads (useRecipes). For the Kitchen tile and Find recipes, which only
 * need titles and statuses.
 */
export function useRecipeRows(householdId: string) {
    const load = useCallback(() => fetchRecipes(householdId), [householdId]);
    const { data, loading, error } = useAsyncData(['recipe-rows', householdId], load);
    return { recipes: data ?? NO_RECIPES, loading, error };
}
