import { useCallback, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { useIngredientsOf, useProfiles } from '../health/healthApi';
import type { Profile } from '../health/rules';
import { fetchRecipes, type Recipe, type RecipeIngredient } from '../kitchen/kitchenApi';
import { draftFromLibrary, fetchLibraryMeal } from '../kitchen/mealDbApi';
import { usePantry } from '../kitchen/usePantry';
import { useNutritionData } from '../nutrition/nutritionApi';
import { matchFood, nameKey } from '../nutrition/nutritionMath';
import { itemKey } from '../shopping/deals/dealMath';
import { useSaleTags } from '../shopping/deals/dealsApi';
import { rankSuggestions, type Candidate, type MealKind, type PricePoint, type SuggestContext, type Suggestion } from './suggestMath';

/*
  Gathers what recipe suggestions need (suggestMath.ts ranks them): the book,
  a few ideas from the free recipe library (TheMealDB) built around what's in
  the pantry, on sale or in the garden, the household's prices, and who's
  eating. Everything is worked out in the browser; only the library is asked
  for recipes, by ingredient name.
*/

const LIBRARY = 'https://www.themealdb.com/api/json/v1/1';
const HALF_DAY = 12 * 60 * 60_000;
const NO_RECENT = new Set<string>();

function toIso(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const loadTypical = () => import('./typicalPrices').then((m) => m.TYPICAL_CENTS_PER_100G);

/** The household's latest price per item, after coupons (a year of history). */
function usePricePoints(householdId: string) {
    const load = useCallback(async () => {
        const since = new Date(Date.now() - 365 * 86_400_000).toISOString();
        const { data, error } = await supabase
            .from('shopping_prices')
            .select('item_key, quantity, price_cents, coupon_cents, recorded_at')
            .eq('household_id', householdId)
            .is('replaced_by_receipt', null)
            .gte('recorded_at', since)
            .order('recorded_at', { ascending: false });
        if (error) throw error;
        const map = new Map<string, PricePoint>();
        for (const row of data ?? []) {
            if (map.has(row.item_key) || row.price_cents === null) continue;
            map.set(row.item_key, { quantity: row.quantity, cents: Math.max(0, row.price_cents - (row.coupon_cents ?? 0)) });
        }
        return map;
    }, [householdId]);
    return useAsyncData(['suggest-prices', householdId], load, undefined, { staleTime: SUGGEST_FRESH }).data;
}

/** Crops growing in the garden whose harvest window is open today. */
function useHarvest(householdId: string, today: string) {
    const load = useCallback(async () => {
        const { data, error } = await supabase
            .from('garden_plantings')
            .select('crop_key, harvest_from, harvest_to')
            .eq('household_id', householdId)
            .eq('status', 'growing')
            .lte('harvest_from', today);
        if (error) throw error;
        const open = (data ?? []).filter((p) => !p.harvest_to || p.harvest_to >= today);
        if (open.length === 0) return [];
        const { cropByKey } = await import('../garden/guide');
        return [...new Set(open.map((p) => cropByKey(p.crop_key)?.name).filter((n): n is string => Boolean(n)))];
    }, [householdId, today]);
    return useAsyncData(['suggest-harvest', householdId, today], load, undefined, { staleTime: SUGGEST_FRESH }).data;
}

/** Everything suggestions are ranked against; null until it's all in. */
export function useSuggestContext(householdId: string, options: { eating?: Profile[] | null; recent?: Set<string> } = {}): SuggestContext | null {
    const today = toIso(new Date());
    const nutrition = useNutritionData(householdId);
    const typical = useAsyncData(['suggest-typical'], loadTypical, undefined, { staleTime: Infinity, refetchOnWindowFocus: false }).data;
    const pantry = usePantry(householdId);
    const prices = usePricePoints(householdId);
    const sales = useSaleTags(householdId, SUGGEST_FRESH);
    const harvest = useHarvest(householdId, today);
    const { profiles, loading: profilesLoading } = useProfiles(householdId);
    const eating = options.eating ?? profiles;
    const recent = options.recent ?? NO_RECENT;

    return useMemo(() => {
        if (!nutrition || !typical || pantry.loading || !prices || !harvest || profilesLoading) return null;
        return {
            foods: nutrition.foods,
            matches: nutrition.matches,
            typical,
            pantry: pantry.items.map((i) => ({ name: i.name, quantity: i.quantity, expiresOn: i.expires_on })),
            prices,
            sales: (sales ?? []).map((d) => ({ itemKey: d.item_key, name: d.item_name, saleCents: d.sale_cents, regularCents: d.regular_cents, store: d.store_label })),
            harvest,
            eating,
            recent,
            today,
        };
    }, [nutrition, typical, pantry.loading, pantry.items, prices, sales, harvest, profilesLoading, eating, recent, today]);
}

/** Book recipes as candidates. */
export function bookCandidates(recipes: Recipe[], ingredientsByRecipe: Map<string, RecipeIngredient[]>, photoOf?: (r: Recipe) => string | null): Candidate[] {
    return recipes.map((r) => ({
        key: `book:${r.id}`,
        source: 'book' as const,
        id: r.id,
        title: r.title,
        course: r.course,
        servings: r.servings,
        servingsAssumed: false,
        ingredients: (ingredientsByRecipe.get(r.id) ?? []).map((i) => ({ name: i.name, quantity: i.quantity })),
        photoUrl: photoOf ? photoOf(r) : null,
    }));
}

const NO_RECIPES: Recipe[] = [];

/**
 * Suggestions reuse prices, the harvest, sales and the book for 5 minutes, so
 * returning to the overview doesn't fetch them again; pages that show these
 * still refresh them as usual (each reader keeps its own freshness).
 */
const SUGGEST_FRESH = 5 * 60_000;

/** The book without the recipe book's heavier load: rows plus ingredients (shared keys). */
export function useBookCandidates(householdId: string, enabled = true): Candidate[] | null {
    const load = useCallback(() => fetchRecipes(householdId), [householdId]);
    const rows = useAsyncData(['recipe-rows', householdId], load, undefined, { enabled, staleTime: SUGGEST_FRESH });
    const recipes = rows.data ?? NO_RECIPES;
    const ingredients = useIngredientsOf(
        recipes.map((r) => r.id),
        enabled,
        SUGGEST_FRESH,
    );
    return useMemo(() => {
        if (!enabled || !rows.data) return null;
        if (recipes.length > 0 && ingredients.size === 0) return null;
        return bookCandidates(recipes, ingredients);
    }, [enabled, rows.data, recipes, ingredients]);
}

// ---------- Ideas from the recipe library ----------

async function libraryJson(path: string): Promise<{ meals: Record<string, string | null>[] | null | string }> {
    const res = await fetch(`${LIBRARY}/${path}`);
    if (!res.ok) throw new Error(`The recipe library answered ${res.status}.`);
    return res.json();
}

/** TheMealDB's ingredient names, to search by ones it knows. Kept for the session. */
async function loadLibraryIngredients(): Promise<string[]> {
    const data = await libraryJson('list.php?i=list');
    return Array.isArray(data.meals) ? data.meals.map((m) => String(m.strIngredient ?? '')).filter(Boolean) : [];
}

/**
 * What to build library ideas around, most useful first: pantry items about to
 * expire, the garden's harvest, things on sale, then the rest of the pantry.
 */
export function librarySeeds(ctx: SuggestContext): string[] {
    const soon = ctx.pantry
        .filter((p) => p.quantity > 0 && p.expiresOn && p.expiresOn >= ctx.today && p.expiresOn <= addDays(ctx.today, 5))
        .map((p) => p.name);
    const rest = ctx.pantry.filter((p) => p.quantity > 0).map((p) => p.name);
    const names = [...soon, ...ctx.harvest, ...ctx.sales.map((s) => s.name), ...rest];
    // The built-in food's name is the plain one ("chicken thigh" for "boneless skinless chicken thighs")
    return [...new Set(names.map((n) => matchFood(n, ctx.foods)?.names[0] ?? nameKey(n)))];
}

function addDays(iso: string, days: number): string {
    const d = new Date(`${iso}T12:00:00`);
    d.setDate(d.getDate() + days);
    return toIso(d);
}

/** Up to three seeds the library knows by name. */
function pickLibrarySeeds(seeds: string[], known: string[]): string[] {
    const byKey = new Map(known.map((k) => [itemKey(k), k]));
    const picked: string[] = [];
    for (const seed of seeds) {
        const hit = byKey.get(itemKey(seed)) ?? byKey.get(itemKey(seed.split(' ').pop() ?? seed));
        if (hit && !picked.includes(hit)) picked.push(hit);
        if (picked.length === 3) break;
    }
    return picked;
}

const NO_CANDIDATES: Candidate[] = [];

/** About nine library recipes around the household's seeds, kept half a day. */
export function useLibraryCandidates(seeds: string[] | null): Candidate[] {
    const known = useAsyncData(['library-ingredients'], loadLibraryIngredients, undefined, {
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        enabled: seeds !== null && seeds.length > 0,
    }).data;
    const picked = useMemo(() => (seeds && known ? pickLibrarySeeds(seeds, known) : []), [seeds, known]);
    const key = picked.join('|');
    const load = useCallback(async () => {
        const lists = await Promise.all(
            key.split('|').map((seed) => libraryJson(`filter.php?i=${encodeURIComponent(seed.toLowerCase().replace(/\s+/g, '_'))}`).catch(() => ({ meals: null }))),
        );
        // Take from each seed in turn so one doesn't crowd out the others
        const ids: string[] = [];
        const columns = lists.map((l) => (Array.isArray(l.meals) ? l.meals.map((m) => String(m.idMeal)) : []));
        for (let i = 0; ids.length < 9 && columns.some((c) => i < c.length); i++) {
            for (const c of columns) if (c[i] && !ids.includes(c[i]) && ids.length < 9) ids.push(c[i]);
        }
        const meals = await Promise.all(ids.map((id) => fetchLibraryMeal(id).catch(() => null)));
        return meals
            .filter((m): m is Record<string, string | null> => m !== null)
            .map((m): Candidate => {
                const draft = draftFromLibrary(m);
                return {
                    key: `library:${m.idMeal}`,
                    source: 'library',
                    id: String(m.idMeal),
                    title: draft.title,
                    course: draft.course,
                    servings: null,
                    servingsAssumed: true,
                    ingredients: draft.ingredients,
                    photoUrl: draft.photoUrl,
                };
            });
    }, [key]);
    const ideas = useAsyncData(['suggest-library', key], load, undefined, { staleTime: HALF_DAY, refetchOnWindowFocus: false, enabled: key.length > 0 });
    return ideas.data ?? NO_CANDIDATES;
}

/**
 * Suggestions for a household: the book (passed in, or loaded) plus library
 * ideas, ranked for who's eating. Library recipes leave out titles already in
 * the book.
 */
export function useSuggestions(
    householdId: string,
    options: { meal?: MealKind; book?: Candidate[] | null; eating?: Profile[] | null; recent?: Set<string>; library?: boolean } = {},
): Suggestion[] | null {
    const loadedBook = useBookCandidates(householdId, options.book === undefined);
    const book = options.book !== undefined ? options.book : loadedBook;
    const ctx = useSuggestContext(householdId, { eating: options.eating, recent: options.recent });
    const seeds = useMemo(() => (ctx && options.library !== false ? librarySeeds(ctx) : null), [ctx, options.library]);
    const library = useLibraryCandidates(seeds);
    const meal = options.meal;
    return useMemo(() => {
        if (!ctx || !book) return null;
        const titles = new Set(book.map((c) => c.title.trim().toLowerCase()));
        const ideas = library.filter((c) => !titles.has(c.title.trim().toLowerCase()));
        return rankSuggestions([...book, ...ideas], ctx, meal);
    }, [ctx, book, library, meal]);
}
