import { useCallback } from 'react';
import { throwFunctionError } from '../../../lib/functionError';
import { queryClient } from '../../../lib/queryClient';
import { asRows } from '../../../lib/sql';
import { supabase } from '../../../lib/supabase';
import { useAsyncData } from '../../../lib/useAsyncData';
import { fetchMyPersonId } from '../../calendar/calendarApi';
import { JOURNAL_NUTRIENTS, weekDays, type JournalNutrient, type MealKey, type Values } from './foodMath';
import type { FoodDetail, FoodSearchRow } from '../../../../supabase/functions/_shared/fdcFood.ts';

/**
 * One person's food log (health_nutrition_journal_phase79).
 *
 * Every query reads under the app's own prefix, ['food', …], so one change can
 * refresh the day, the week and the recent list together. Row-level security
 * limits every row to the signed-in person, so the app never names anyone else.
 *
 * Everything here stays out of the offline cache (lib/offlineCache.ts skips
 * 'food'), because what someone ate is not something to leave on a device.
 */

/** A value column in the database, per nutrient. */
const VALUE_COLUMNS: Record<JournalNutrient, string> = {
    kcal: 'kcal',
    protein: 'protein_g',
    carbs: 'carbs_g',
    fat: 'fat_g',
    fiber: 'fiber_g',
    sugar: 'sugar_g',
    satFat: 'sat_fat_g',
    cholesterol: 'cholesterol_mg',
    sodium: 'sodium_mg',
    potassium: 'potassium_mg',
    calcium: 'calcium_mg',
    iron: 'iron_mg',
    vitaminC: 'vitamin_c_mg',
    vitaminA: 'vitamin_a_ug',
    vitaminD: 'vitamin_d_ug',
};

const ENTRY_COLUMNS = [
    'id',
    'day',
    'meal',
    'meal_label',
    'source',
    'fdc_id',
    'custom_food_id',
    'custom_recipe_id',
    'description',
    'brand',
    'amount',
    'unit',
    'grams',
    'logged_at',
    ...Object.values(VALUE_COLUMNS),
].join(', ');

export type FoodSource = 'usda' | 'custom' | 'recipe' | 'manual';

export interface LoggedEntry {
    id: string;
    day: string;
    meal: MealKey;
    mealLabel: string | null;
    source: FoodSource;
    fdcId: number | null;
    customFoodId: string | null;
    customRecipeId: string | null;
    description: string;
    brand: string | null;
    amount: number;
    unit: string;
    grams: number | null;
    values: Values;
    loggedAt: string;
}

function numberOrNull(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readValues(row: Record<string, unknown>): Values {
    const out = {} as Values;
    for (const key of JOURNAL_NUTRIENTS) out[key] = numberOrNull(row[VALUE_COLUMNS[key]]);
    return out;
}

function writeValues(values: Values): Record<string, number | null> {
    const out: Record<string, number | null> = {};
    for (const key of JOURNAL_NUTRIENTS) out[VALUE_COLUMNS[key]] = values[key];
    return out;
}

function readEntry(row: Record<string, unknown>): LoggedEntry {
    return {
        id: String(row.id),
        day: String(row.day),
        meal: (row.meal ?? 'other') as MealKey,
        mealLabel: typeof row.meal_label === 'string' ? row.meal_label : null,
        source: (row.source ?? 'manual') as FoodSource,
        fdcId: numberOrNull(row.fdc_id),
        customFoodId: typeof row.custom_food_id === 'string' ? row.custom_food_id : null,
        customRecipeId: typeof row.custom_recipe_id === 'string' ? row.custom_recipe_id : null,
        description: String(row.description ?? ''),
        brand: typeof row.brand === 'string' ? row.brand : null,
        amount: numberOrNull(row.amount) ?? 1,
        unit: String(row.unit ?? 'serving'),
        grams: numberOrNull(row.grams),
        values: readValues(row),
        loggedAt: String(row.logged_at ?? ''),
    };
}

/** The day's entries, oldest first. */
export async function fetchFoodDay(day: string): Promise<LoggedEntry[]> {
    const me = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('food_log_entries')
        .select(ENTRY_COLUMNS)
        .eq('person_id', me)
        .eq('day', day)
        .order('logged_at', { ascending: true });
    if (error) throw error;
    return asRows<Record<string, unknown>>(data).map(readEntry);
}

const NO_ENTRIES: LoggedEntry[] = [];

export function useFoodDay(day: string, enabled = true) {
    const load = useCallback(() => fetchFoodDay(day), [day]);
    const query = useAsyncData(['food', 'day', day], load, undefined, { enabled });
    return {
        entries: query.data ?? NO_ENTRIES,
        loading: query.loading,
        error: query.error,
        refresh: query.refresh,
    };
}

/** A week's entries, grouped by day. */
export async function fetchFoodWeek(start: string): Promise<Map<string, LoggedEntry[]>> {
    const me = await fetchMyPersonId();
    const days = weekDays(start);
    const { data, error } = await supabase
        .from('food_log_entries')
        .select(ENTRY_COLUMNS)
        .eq('person_id', me)
        .in('day', days)
        .order('logged_at', { ascending: true });
    if (error) throw error;
    const map = new Map<string, LoggedEntry[]>(days.map((day) => [day, []]));
    for (const entry of asRows<Record<string, unknown>>(data).map(readEntry)) {
        map.get(entry.day)?.push(entry);
    }
    return map;
}

const NO_WEEK = new Map<string, LoggedEntry[]>();

export function useFoodWeek(start: string, enabled = true) {
    const load = useCallback(() => fetchFoodWeek(start), [start]);
    const query = useAsyncData(['food', 'week', start], load, undefined, { enabled });
    return {
        days: query.data ?? NO_WEEK,
        loading: query.loading,
        error: query.error,
    };
}

/** The last few things logged, newest first, for "log this again". */
export async function fetchRecentFoods(): Promise<LoggedEntry[]> {
    const me = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('food_log_entries')
        .select(ENTRY_COLUMNS)
        .eq('person_id', me)
        .order('logged_at', { ascending: false })
        .limit(60);
    if (error) throw error;
    // One row per food name, whatever the case
    const seen = new Set<string>();
    const out: LoggedEntry[] = [];
    for (const entry of asRows<Record<string, unknown>>(data).map(readEntry)) {
        const key = `${entry.description.toLowerCase()}|${entry.unit.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(entry);
    }
    return out.slice(0, 12);
}

export function useRecentFoods() {
    const query = useAsyncData(['food', 'recent'], fetchRecentFoods);
    return { recent: query.data ?? NO_ENTRIES, loading: query.loading };
}

// ---------- Writing ----------

export interface NewEntry {
    day: string;
    meal: MealKey;
    mealLabel?: string | null;
    source: FoodSource;
    fdcId?: number | null;
    customFoodId?: string | null;
    customRecipeId?: string | null;
    description: string;
    brand?: string | null;
    amount: number;
    unit: string;
    grams?: number | null;
    values: Values;
}

export async function logFood(input: NewEntry): Promise<void> {
    const me = await fetchMyPersonId();
    const { error } = await supabase.from('food_log_entries').insert({
        person_id: me,
        day: input.day,
        meal: input.meal,
        meal_label: input.mealLabel?.trim() ? input.mealLabel.trim().slice(0, 60) : null,
        source: input.source,
        fdc_id: input.fdcId ?? null,
        custom_food_id: input.customFoodId ?? null,
        custom_recipe_id: input.customRecipeId ?? null,
        description: input.description.trim().slice(0, 300),
        brand: input.brand?.trim() ? input.brand.trim().slice(0, 200) : null,
        amount: input.amount,
        unit: input.unit.trim().slice(0, 40) || 'serving',
        grams: input.grams ?? null,
        ...writeValues(input.values),
    });
    if (error) throw error;
    await refreshFood();
}

export async function updateEntry(
    id: string,
    patch: { meal?: MealKey; mealLabel?: string | null; amount?: number; unit?: string; day?: string },
): Promise<void> {
    const { error } = await supabase.from('food_log_entries').update(patch as never).eq('id', id);
    if (error) throw error;
    await refreshFood();
}

export async function deleteEntry(id: string): Promise<void> {
    const { error } = await supabase.from('food_log_entries').delete().eq('id', id);
    if (error) throw error;
    await refreshFood();
}

/** One prefix for everything the journal caches, so a change updates all of it. */
export async function refreshFood(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: ['food'] });
}

// ---------- My foods ----------

export interface CustomFood {
    id: string;
    name: string;
    brand: string | null;
    servingAmount: number;
    servingUnit: string;
    gramsPerServing: number | null;
    values: Values;
}

const FOOD_COLUMNS = ['id', 'name', 'brand', 'serving_amount', 'serving_unit', 'grams_per_serving', ...Object.values(VALUE_COLUMNS)].join(', ');

export async function fetchCustomFoods(): Promise<CustomFood[]> {
    const me = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('custom_foods')
        .select(FOOD_COLUMNS)
        .eq('person_id', me)
        .order('name', { ascending: true });
    if (error) throw error;
    return asRows<Record<string, unknown>>(data).map((row) => ({
        id: String(row.id),
        name: String(row.name ?? ''),
        brand: typeof row.brand === 'string' ? row.brand : null,
        servingAmount: numberOrNull(row.serving_amount) ?? 1,
        servingUnit: String(row.serving_unit ?? 'serving'),
        gramsPerServing: numberOrNull(row.grams_per_serving),
        values: readValues(row),
    }));
}

export function useCustomFoods() {
    const query = useAsyncData(['food', 'customs'], fetchCustomFoods);
    return { foods: query.data ?? [], loading: query.loading, error: query.error };
}

export async function saveCustomFood(input: Omit<CustomFood, 'id'> & { id?: string }): Promise<void> {
    const me = await fetchMyPersonId();
    const row = {
        person_id: me,
        name: input.name.trim().slice(0, 200),
        brand: input.brand?.trim() ? input.brand.trim().slice(0, 200) : null,
        serving_amount: input.servingAmount,
        serving_unit: input.servingUnit.trim().slice(0, 40) || 'serving',
        grams_per_serving: input.gramsPerServing,
        updated_at: new Date().toISOString(),
        ...writeValues(input.values),
    };
    const { error } = input.id
        ? await supabase.from('custom_foods').update(row).eq('id', input.id)
        : await supabase.from('custom_foods').insert(row);
    if (error) throw error;
    await refreshFood();
}

export async function deleteCustomFood(id: string): Promise<void> {
    const { error } = await supabase.from('custom_foods').delete().eq('id', id);
    if (error) throw error;
    await refreshFood();
}

// ---------- My recipes ----------

export interface RecipeIngredient {
    id?: string;
    name: string;
    grams: number;
    per100: Values;
}

export interface CustomRecipe {
    id: string;
    name: string;
    servings: number;
    notes: string | null;
    ingredients: RecipeIngredient[];
}

export async function fetchCustomRecipes(): Promise<CustomRecipe[]> {
    const me = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('custom_recipes')
        .select('id, name, servings, notes')
        .eq('person_id', me)
        .order('name', { ascending: true });
    if (error) throw error;
    const recipes = asRows<{ id: string; name: string; servings: number; notes: string | null }>(data);
    if (recipes.length === 0) return [];
    const { data: rows, error: ingredientError } = await supabase
        .from('custom_recipe_ingredients')
        .select('id, recipe_id, name, grams, per_100g, position')
        .in(
            'recipe_id',
            recipes.map((r) => r.id),
        )
        .order('position', { ascending: true });
    if (ingredientError) throw ingredientError;
    const byRecipe = new Map<string, RecipeIngredient[]>();
    for (const row of asRows<Record<string, unknown>>(rows)) {
        const recipeId = String(row.recipe_id);
        const per100 = readValues((row.per_100g ?? {}) as Record<string, unknown>);
        const list = byRecipe.get(recipeId) ?? [];
        list.push({ id: String(row.id), name: String(row.name ?? ''), grams: numberOrNull(row.grams) ?? 0, per100 });
        byRecipe.set(recipeId, list);
    }
    return recipes.map((recipe) => ({
        id: recipe.id,
        name: recipe.name,
        servings: numberOrNull(recipe.servings) ?? 1,
        notes: recipe.notes,
        ingredients: byRecipe.get(recipe.id) ?? [],
    }));
}

export function useCustomRecipes() {
    const query = useAsyncData(['food', 'recipes'], fetchCustomRecipes);
    return { recipes: query.data ?? [], loading: query.loading, error: query.error };
}

export async function saveCustomRecipe(input: {
    id?: string;
    name: string;
    servings: number;
    notes?: string | null;
    ingredients: RecipeIngredient[];
}): Promise<void> {
    const me = await fetchMyPersonId();
    const row = {
        person_id: me,
        name: input.name.trim().slice(0, 200),
        servings: input.servings,
        notes: input.notes?.trim() ? input.notes.trim().slice(0, 2000) : null,
        updated_at: new Date().toISOString(),
    };
    const { data, error } = input.id
        ? await supabase.from('custom_recipes').update(row).eq('id', input.id).select('id').single()
        : await supabase.from('custom_recipes').insert(row).select('id').single();
    if (error) throw error;
    const recipeId = String((data as { id?: string } | null)?.id ?? input.id ?? '');
    if (!recipeId) throw new Error("The recipe couldn't be saved.");

    // Ingredients are replaced together, so an edit can never leave a stray row
    const { error: clearError } = await supabase.from('custom_recipe_ingredients').delete().eq('recipe_id', recipeId);
    if (clearError) throw clearError;
    if (input.ingredients.length > 0) {
        const { error: insertError } = await supabase.from('custom_recipe_ingredients').insert(
            input.ingredients.map((ingredient, index) => ({
                recipe_id: recipeId,
                position: index,
                name: ingredient.name.trim().slice(0, 200),
                grams: ingredient.grams,
                per_100g: writeValues(ingredient.per100),
            })),
        );
        if (insertError) throw insertError;
    }
    await refreshFood();
}

export async function deleteCustomRecipe(id: string): Promise<void> {
    const { error } = await supabase.from('custom_recipes').delete().eq('id', id);
    if (error) throw error;
    await refreshFood();
}

// ---------- Favourites ----------

export interface FoodFavorite {
    id: string;
    name: string;
    source: FoodSource;
    fdcId: number | null;
    customFoodId: string | null;
    customRecipeId: string | null;
    defaultAmount: number;
    defaultUnit: string;
}

export async function fetchFavorites(): Promise<FoodFavorite[]> {
    const me = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('food_favorites')
        .select('id, name, source, fdc_id, custom_food_id, custom_recipe_id, default_amount, default_unit')
        .eq('person_id', me)
        .order('name', { ascending: true });
    if (error) throw error;
    return asRows<Record<string, unknown>>(data).map((row) => ({
        id: String(row.id),
        name: String(row.name ?? ''),
        source: (row.source ?? 'manual') as FoodSource,
        fdcId: numberOrNull(row.fdc_id),
        customFoodId: typeof row.custom_food_id === 'string' ? row.custom_food_id : null,
        customRecipeId: typeof row.custom_recipe_id === 'string' ? row.custom_recipe_id : null,
        defaultAmount: numberOrNull(row.default_amount) ?? 1,
        defaultUnit: String(row.default_unit ?? 'serving'),
    }));
}

export function useFavorites() {
    const query = useAsyncData(['food', 'favorites'], fetchFavorites);
    return { favorites: query.data ?? [], loading: query.loading };
}

export async function addFavorite(input: Omit<FoodFavorite, 'id'>): Promise<void> {
    const me = await fetchMyPersonId();
    const { error } = await supabase.from('food_favorites').insert({
        person_id: me,
        name: input.name.slice(0, 200),
        source: input.source,
        fdc_id: input.fdcId,
        custom_food_id: input.customFoodId,
        custom_recipe_id: input.customRecipeId,
        default_amount: input.defaultAmount,
        default_unit: input.defaultUnit.slice(0, 40) || 'serving',
    });
    if (error && error.code !== '23505') throw error;
    await refreshFood();
}

export async function removeFavorite(id: string): Promise<void> {
    const { error } = await supabase.from('food_favorites').delete().eq('id', id);
    if (error) throw error;
    await refreshFood();
}

// ---------- USDA, through the function ----------

async function callHealthFood<T>(body: Record<string, unknown>): Promise<T> {
    const { data, error } = await supabase.functions.invoke<T & { error?: string }>('health-food', { body });
    if (error) return throwFunctionError(error);
    if (!data) throw new Error('USDA gave no answer.');
    return data;
}

export async function searchUsdaFoods(query: string): Promise<FoodSearchRow[]> {
    const data = await callHealthFood<{ results: FoodSearchRow[] }>({ action: 'search', query });
    return data.results ?? [];
}

export async function fetchUsdaFood(fdcId: number): Promise<FoodDetail> {
    const data = await callHealthFood<{ food: FoodDetail }>({ action: 'detail', fdcId });
    return data.food;
}

/** A search runs only once there are two letters, and is named by its words. */
export function useFoodSearch(query: string) {
    const trimmed = query.trim();
    const load = useCallback(() => searchUsdaFoods(trimmed), [trimmed]);
    const key = trimmed.toLowerCase();
    const result = useAsyncData(['food', 'search', key], load, undefined, { enabled: key.length >= 2, staleTime: 60_000 });
    return {
        results: result.data ?? ([] as FoodSearchRow[]),
        loading: result.loading,
        error: result.error,
    };
}
