import { FunctionsHttpError } from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo } from 'react';
import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { emptyNutrition, nameKey, NUTRIENTS, recipeNutrition, type Food, type Grams, type NamedFood, type Nutrition, type RecipeNutrition } from './nutritionMath';

const NO_FOODS: NamedFood[] = [];
const NO_MATCHES = new Map<string, Food | null>();
const loadFoods = () => import('./foods').then((m) => m.FOODS);

/** The built-in foods, downloaded once when first needed (nutrition_phase43). */
export function useFoods(enabled = true): NamedFood[] | null {
    const query = useAsyncData(['nutrition-foods'], loadFoods, undefined, { staleTime: Infinity, refetchOnWindowFocus: false, enabled });
    return enabled ? query.data : NO_FOODS;
}

function toNutrition(values: unknown): Nutrition {
    const out = emptyNutrition();
    const v = (values ?? {}) as Record<string, unknown>;
    for (const n of NUTRIENTS) if (typeof v[n] === 'number') out[n] = v[n] as number;
    return out;
}

/** The household's USDA matches by ingredient name; null means "don't count it". */
export function useNutritionMatches(householdId: string, enabled = true): Map<string, Food | null> | null {
    const load = useCallback(async () => {
        const { data, error } = await supabase.from('nutrition_matches').select('name_key, fdc_id, description, per100, grams').eq('household_id', householdId);
        if (error) throw error;
        const map = new Map<string, Food | null>();
        for (const row of data ?? []) {
            map.set(
                row.name_key,
                row.fdc_id === null
                    ? null
                    : { key: `fdc:${row.fdc_id}`, label: row.description ?? 'USDA food', per100: toNutrition(row.per100), grams: (row.grams ?? {}) as Grams },
            );
        }
        return map;
    }, [householdId]);
    const query = useAsyncData(['nutrition-matches', householdId], load, undefined, { staleTime: 5 * 60_000, enabled });
    return enabled ? query.data : NO_MATCHES;
}

/** Foods and matches together: what a recipe's nutrition needs. Null until both are in. */
export function useNutritionData(householdId: string, enabled = true) {
    const foods = useFoods(enabled);
    const matches = useNutritionMatches(householdId, enabled);
    return foods && matches ? { foods, matches } : null;
}

/** One recipe's nutrition, or null while the foods load. */
export function useRecipeNutrition(householdId: string, ingredients: { name: string; quantity: string | null }[], servings: number | null): RecipeNutrition | null {
    const data = useNutritionData(householdId);
    return useMemo(() => (data ? recipeNutrition(ingredients, servings, data.foods, data.matches) : null), [data, ingredients, servings]);
}

export function refreshNutritionMatches(householdId: string): Promise<void> {
    return queryClient.invalidateQueries({ queryKey: ['nutrition-matches', householdId] });
}

async function callLookup<T>(body: Record<string, unknown>): Promise<T> {
    const { data, error } = await supabase.functions.invoke<T & { error?: string }>('nutrition-lookup', { body });
    if (error) {
        if (error instanceof FunctionsHttpError) {
            const detail = (await error.context.json().catch(() => null)) as { error?: string } | null;
            throw new Error(detail?.error ?? error.message);
        }
        throw error;
    }
    if (!data) throw new Error('USDA lookup gave no answer.');
    return data;
}

export interface LookupResult {
    matched: number;
    none: number;
    failed: string[];
    error: string | null;
}

/** Finds names on USDA and remembers the best match for the household. */
export async function lookUpOnUsda(householdId: string, names: string[]): Promise<LookupResult> {
    const data = await callLookup<{ matches: { fdc_id: number | null }[]; failed: string[]; error?: string }>({ action: 'match', householdId, names });
    await refreshNutritionMatches(householdId);
    return {
        matched: data.matches.filter((m) => m.fdc_id !== null).length,
        none: data.matches.filter((m) => m.fdc_id === null).length,
        failed: data.failed ?? [],
        error: data.error ?? null,
    };
}

export interface UsdaResult {
    fdcId: number;
    description: string;
    dataType: string | null;
    per100: Partial<Nutrition>;
}

export async function searchUsda(query: string): Promise<UsdaResult[]> {
    const data = await callLookup<{ results: UsdaResult[] }>({ action: 'search', query });
    return data.results;
}

/** Saves a chosen USDA food for an ingredient name; null means "don't count it". */
export async function chooseUsda(householdId: string, name: string, fdcId: number | null): Promise<void> {
    await callLookup({ action: 'choose', householdId, name, fdcId });
    await refreshNutritionMatches(householdId);
}

/** Goes back to the built-in table (or nothing) for a name. */
export async function forgetMatch(householdId: string, nameKey: string): Promise<void> {
    const { error } = await supabase.from('nutrition_matches').delete().eq('household_id', householdId).eq('name_key', nameKey);
    if (error) throw error;
    await refreshNutritionMatches(householdId);
}

/** How many each recipe serves, for nutrition per serving on the meal plan. */
export function useRecipeServings(recipeIds: string[]): Map<string, number | null> | null {
    const key = [...new Set(recipeIds)].sort().join(',');
    const load = useCallback(async () => {
        const { data, error } = await supabase.from('recipes').select('id, servings').in('id', key.split(','));
        if (error) throw error;
        return new Map((data ?? []).map((r) => [r.id, r.servings]));
    }, [key]);
    return useAsyncData(['recipe-servings', key], load, undefined, { enabled: key.length > 0 }).data;
}

// Names already sent this session (household:name), and whether a lookup is running
const tried = new Set<string>();
let lookingUp = false;

/**
 * Looks up ingredients the built-in table doesn't know on USDA by itself, up
 * to 12 at a time and each name once a session (nutrition_phase43). Matches
 * refresh nutrition_matches, which brings the next names, if any.
 */
export function useAutoLookup(householdId: string, names: string[]): void {
    const key = [...new Set(names.map(nameKey))].sort().join('|');
    useEffect(() => {
        if (!key || lookingUp) return;
        const fresh = key.split('|').filter((n) => !tried.has(`${householdId}:${n}`)).slice(0, 12);
        if (fresh.length === 0) return;
        lookingUp = true;
        for (const n of fresh) tried.add(`${householdId}:${n}`);
        lookUpOnUsda(householdId, fresh)
            .catch(() => undefined)
            .finally(() => {
                lookingUp = false;
            });
    }, [householdId, key]);
}
