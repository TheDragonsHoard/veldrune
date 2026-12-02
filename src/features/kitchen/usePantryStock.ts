import { useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';

/** How the pantry stands for one ingredient (recipe_pantry_stock in pantry_stock_phase24.sql). */
export type StockStatus = 'enough' | 'short' | 'out' | 'have' | 'missing';

export interface IngredientStock {
    ingredient_position: number;
    ingredient_name: string;
    status: StockStatus;
    /** For 'short': how much the pantry has, in the recipe's unit. */
    have_amount: number | null;
    have_unit: string | null;
    item_name: string | null;
}

const NO_STOCK = new Map<number, IngredientStock>();

async function fetchPantryStock(recipeId: string): Promise<IngredientStock[]> {
    const { data, error } = await supabase.rpc('recipe_pantry_stock', { recipe_id_input: recipeId });
    if (error) throw error;
    return (data ?? []) as IngredientStock[];
}

/**
 * Pantry stock for each of a recipe's ingredients, by ingredient position. The key
 * starts with ['pantry', householdId], so anything that refreshes the pantry (making
 * a recipe, undoing it) refreshes this too.
 */
export function usePantryStock(householdId: string, recipeId: string) {
    const load = useCallback(async () => {
        const rows = await fetchPantryStock(recipeId);
        return new Map(rows.map((row) => [row.ingredient_position, row]));
    }, [recipeId]);

    const { data, loading, error } = useAsyncData(['pantry', householdId, 'stock', recipeId], load);
    return { stock: data ?? NO_STOCK, loading, error };
}
