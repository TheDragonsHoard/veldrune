import { useCallback } from 'react';
import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { addRecipeToShopping } from '../kitchen/kitchenApi';
import { DEFAULT_SLOTS, MEALS, slotsFromRows, type Meal, type MealSlots, type PlannedMeal } from './mealMath';

const COLUMNS = 'id, day, meal, recipe_id, title, notes, created_at';

/** Planned meals from one day to another, inclusive (meals_phase36.sql). */
export async function fetchMeals(householdId: string, from: string, to: string): Promise<PlannedMeal[]> {
    const { data, error } = await supabase
        .from('meal_plan')
        .select(COLUMNS)
        .eq('household_id', householdId)
        .gte('day', from)
        .lte('day', to)
        .order('day')
        .order('created_at');
    if (error) throw error;
    return data as PlannedMeal[];
}

export async function fetchMealSlots(householdId: string): Promise<MealSlots> {
    const { data, error } = await supabase.from('meal_slots').select('meal, weekdays').eq('household_id', householdId);
    if (error) throw error;
    return slotsFromRows(data);
}

export interface MealInput {
    day: string;
    meal: Meal;
    recipeId: string | null;
    title: string;
    notes: string | null;
}

export async function addMeal(householdId: string, input: MealInput): Promise<void> {
    const createdBy = await fetchMyPersonId();
    const { error } = await supabase.from('meal_plan').insert({
        household_id: householdId,
        day: input.day,
        meal: input.meal,
        recipe_id: input.recipeId,
        title: input.title.trim(),
        notes: input.notes?.trim() || null,
        created_by: createdBy,
    });
    if (error) throw error;
}

export async function updateMeal(mealId: string, input: MealInput): Promise<void> {
    const { error } = await supabase
        .from('meal_plan')
        .update({
            day: input.day,
            meal: input.meal,
            recipe_id: input.recipeId,
            title: input.title.trim(),
            notes: input.notes?.trim() || null,
        })
        .eq('id', mealId);
    if (error) throw error;
}

export async function deleteMeal(mealId: string): Promise<void> {
    const { error } = await supabase.from('meal_plan').delete().eq('id', mealId);
    if (error) throw error;
}

/** Saves which weekdays each meal is planned on (a row per meal, so dinner can be turned off too). */
export async function saveMealSlots(householdId: string, slots: MealSlots): Promise<void> {
    const rows = MEALS.map((meal) => ({ household_id: householdId, meal, weekdays: slots[meal] }));
    const { error } = await supabase.from('meal_slots').upsert(rows, { onConflict: 'household_id,meal' });
    if (error) throw error;
}

export interface WeekShopResult {
    recipes: number;
    added: number;
    inPantry: number;
    alreadyListed: number;
    partlyStocked: number;
}

/** Adds what each recipe needs and the pantry hasn't got, the same as each recipe's own button. */
export async function shopForRecipes(recipeIds: string[], storeId: string | null): Promise<WeekShopResult> {
    const total: WeekShopResult = { recipes: recipeIds.length, added: 0, inPantry: 0, alreadyListed: 0, partlyStocked: 0 };
    // One at a time, so a recipe sees what the one before it already put on the list
    for (const id of recipeIds) {
        const result = await addRecipeToShopping(id, storeId);
        total.added += result.added;
        total.inPantry += result.inPantry;
        total.alreadyListed += result.alreadyListed;
        total.partlyStocked += result.partlyStocked;
    }
    return total;
}

/** After any change: the Meals page and the calendar both read meals, under ['meals', id]. */
export function refreshMeals(householdId: string): Promise<void> {
    return queryClient.invalidateQueries({ queryKey: ['meals', householdId] });
}

const NO_MEALS: PlannedMeal[] = [];

/** Meals in a date range. The Meals page, the overview and the calendar each read their own range. */
export function useMeals(householdId: string, from: string, to: string) {
    const load = useCallback(() => fetchMeals(householdId, from, to), [householdId, from, to]);
    const query = useAsyncData(['meals', householdId, from, to], load);
    // Only ever a list; anything else (an older saved shape) waits for the fresh load
    const meals = Array.isArray(query.data) ? query.data : NO_MEALS;
    return { meals, loading: query.loading, error: query.error };
}

/** Which meals are planned on which weekdays; only the Meals page needs these. */
export function useMealSlots(householdId: string) {
    const load = useCallback(() => fetchMealSlots(householdId), [householdId]);
    const query = useAsyncData(['meals', householdId, 'slots'], load);
    return query.data ?? DEFAULT_SLOTS;
}
