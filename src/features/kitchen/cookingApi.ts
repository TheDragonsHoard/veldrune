import { queryClient } from '../../lib/queryClient';
import { asRows } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { addShoppingItem, fetchShoppingItems } from '../shopping/shoppingApi';
import { fetchPantry, type PantryItem } from './kitchenApi';
import { isLowStock } from './pantryRules';

/**
 * Making a recipe takes its ingredients out of the pantry (pantry_cooking_phase23.sql).
 * The database works out the amounts, converting units the way the shopping list does.
 */

export type CookStatus = 'use' | 'short' | 'missing' | 'unmeasured';

/** One line of the plan: what an ingredient takes from one pantry item, or why it takes nothing. */
export interface CookPlanRow {
    ingredient_name: string;
    needed: string | null;
    pantry_item_id: string | null;
    item_name: string | null;
    unit: string | null;
    use_amount: number | null;
    quantity_before: number | null;
    quantity_after: number | null;
    status: CookStatus;
}

export interface PantryUsage {
    id: string;
    pantry_item_id: string | null;
    item_name: string;
    ingredient_name: string;
    amount_used: number;
    unit: string;
    quantity_before: number;
    quantity_after: number;
}

export interface PantryCook {
    id: string;
    recipe_id: string | null;
    recipe_title: string;
    multiplier: number;
    cooked_by: string | null;
    cooked_at: string;
    undone_at: string | null;
    pantry_usage: PantryUsage[];
}

/** What making a recipe did: a summary, and pantry items it left low or used up. */
export interface CookResult {
    message: string;
    low: PantryItem[];
}

/** How much of the recipe was made. */
export const MULTIPLIERS = [
    { value: 0.5, label: 'Half the recipe' },
    { value: 1, label: 'The recipe as written' },
    { value: 2, label: 'Double' },
    { value: 3, label: 'Triple' },
] as const;

const amountFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** 0.500 -> "0.5", 4 -> "4". The database sends numeric values as numbers or strings. */
export function formatAmount(value: number | string): string {
    return amountFormat.format(Number(value));
}

/** What making it would take, without changing anything. */
export async function planCooking(recipeId: string, multiplier: number): Promise<CookPlanRow[]> {
    const { data, error } = await supabase.rpc('plan_recipe_cooking', {
        recipe_id_input: recipeId,
        multiplier_input: multiplier,
    });
    if (error) throw error;
    return (data ?? []) as CookPlanRow[];
}

/** Takes the ingredients out of the pantry and records it. Returns the cook's id. */
export async function cookRecipe(householdId: string, recipeId: string, multiplier: number): Promise<string> {
    const { data, error } = await supabase.rpc('cook_recipe', {
        recipe_id_input: recipeId,
        multiplier_input: multiplier,
    });
    if (error) throw error;
    await refreshPantryData(householdId);
    return data as string;
}

/** Puts the amounts back. The cook or a manager can undo. */
export async function undoCooking(householdId: string, cookId: string): Promise<void> {
    const { error } = await supabase.rpc('undo_cooking', { cook_id_input: cookId });
    if (error) throw error;
    await refreshPantryData(householdId);
}

/** The pantry and its usage changed, so every page showing them reloads. */
async function refreshPantryData(householdId: string): Promise<void> {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pantry', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['pantry-cooks', householdId] }),
    ]);
}

/**
 * Of the pantry items a recipe just took from, the ones now low (at or under their
 * "low at" level) or used up.
 */
export async function findLowAfterCooking(householdId: string, itemIds: string[]): Promise<PantryItem[]> {
    if (itemIds.length === 0) return [];
    const pantry = await fetchPantry(householdId);
    return pantry.filter((item) => itemIds.includes(item.id) && (isLowStock(item) || item.quantity <= 0));
}

/**
 * Puts low pantry items on the shopping list, skipping any already waiting on it.
 * Each gets a price estimate from past shopping, like any new item.
 */
export async function addLowItemsToShopping(
    householdId: string,
    items: PantryItem[],
    storeId: string | null,
    recipeTitle: string,
): Promise<{ added: number; alreadyListed: number }> {
    const listed = await fetchShoppingItems(householdId);
    const waiting = new Set(listed.filter((i) => !i.checked_at).map((i) => i.name.trim().toLowerCase()));

    let added = 0;
    let alreadyListed = 0;
    for (const item of items) {
        if (waiting.has(item.name.trim().toLowerCase())) {
            alreadyListed += 1;
            continue;
        }
        await addShoppingItem({
            householdId,
            name: item.name,
            quantity: null,
            notes: `Low in the pantry after ${recipeTitle}`,
            storeId,
        });
        added += 1;
    }
    await queryClient.invalidateQueries({ queryKey: ['shopping', householdId] });
    return { added, alreadyListed };
}

/** Recipes made in the last few weeks, newest first, with what each took. */
export async function fetchRecentCooks(householdId: string): Promise<PantryCook[]> {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
        .from('pantry_cooks')
        .select(
            'id, recipe_id, recipe_title, multiplier, cooked_by, cooked_at, undone_at, pantry_usage(id, pantry_item_id, item_name, ingredient_name, amount_used, unit, quantity_before, quantity_after)',
        )
        .eq('household_id', householdId)
        .gte('cooked_at', since)
        .order('cooked_at', { ascending: false })
        .limit(20);
    if (error) throw error;
    return asRows<PantryCook>(data);
}
