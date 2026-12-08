import { useCallback, useMemo } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { listHouseholdMembers } from '../members/memberApi';
import { useHouseholdStores } from '../shopping/stores/useHouseholdStores';
import {
    fetchRecipeIngredients,
    fetchRecipes,
    type Recipe,
    type RecipeIngredient,
} from './kitchenApi';
import { fetchCommentCounts } from './recipeCommentsApi';
import { fetchMadeCounts, fetchPhotoLinks } from './recipePhotosApi';

const NO_RECIPES: Recipe[] = [];
const NO_INGREDIENTS: RecipeIngredient[] = [];
const NO_MAP = new Map<string, never>();

export function useRecipes(householdId: string) {
    const load = useCallback(async () => {
        const [recipes, myPersonId, members, commentCounts, madeCounts] = await Promise.all([
            fetchRecipes(householdId),
            fetchMyPersonId(),
            listHouseholdMembers(householdId),
            fetchCommentCounts(householdId),
            fetchMadeCounts(householdId),
        ]);
        const photoPaths = recipes.map((r) => r.photo_path).filter((p): p is string => Boolean(p));
        const [ingredients, photoUrls] = await Promise.all([
            fetchRecipeIngredients(recipes.map((r) => r.id)),
            // A photo that can't be linked just shows the placeholder
            fetchPhotoLinks(photoPaths).catch(() => new Map<string, string>()),
        ]);
        const names = new Map(members.map((m) => [m.person_id, m.display_name]));
        return { recipes, ingredients, myPersonId, names, commentCounts, madeCounts, photoUrls };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(['recipes', householdId], load);
    const { stores, following } = useHouseholdStores(householdId);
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

    const photoUrls: Map<string, string> = data?.photoUrls ?? NO_MAP;

    /** The photo link for a recipe, if it has one. */
    const photoOf = useCallback(
        (recipe: Recipe) => (recipe.photo_path ? photoUrls.get(recipe.photo_path) ?? null : null),
        [photoUrls],
    );

    return {
        recipes: data?.recipes ?? NO_RECIPES,
        stores,
        /** The stores the household shops now, for Add missing items. */
        following,
        myPersonId: data?.myPersonId ?? null,
        /** Display names by person id, for "added by" and the discussion. */
        names: (data?.names ?? NO_MAP) as Map<string, string>,
        commentCounts: (data?.commentCounts ?? NO_MAP) as Map<string, number>,
        /** How many household "we made it" photos each recipe has. */
        madeCounts: (data?.madeCounts ?? NO_MAP) as Map<string, number>,
        photoOf,
        loading,
        error,
        refresh,
        ingredientsByRecipe,
    };
}

export type RecipesData = ReturnType<typeof useRecipes>;
