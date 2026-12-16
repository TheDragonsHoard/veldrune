/*
  The recipe library: TheMealDB's free public recipe collection, searched from the browser.
  It uses TheMealDB's shared test key ("1") by default, which is meant for
  development and education only. Before a public launch, set VITE_THEMEALDB_KEY
  to a supporter key (one-off payment at themealdb.com) and update the
  data_sources register by migration. Production builds without a supporter key
  leave the library out, so the development key is never shipped; development
  and sample builds keep it on. VITE_RECIPE_LIBRARY=off turns it off in any
  build. The API and its photos allow browser requests, so no server function
  is needed. Saving copies the recipe into the household's book.
*/

import type { Cuisine, Diet } from './categories';
import type { Course } from './courses';
import type { RecipeDraft } from './kitchenApi';

const MEALDB_KEY = import.meta.env.VITE_THEMEALDB_KEY?.trim() || '1';
const RECIPE_LIBRARY_SWITCH = (import.meta.env.VITE_RECIPE_LIBRARY ?? '').trim().toLowerCase();

/**
 * On in development and sample builds. On in a production build only when
 * VITE_THEMEALDB_KEY is set, so the development key `1` never ships publicly.
 * VITE_RECIPE_LIBRARY=off (or 0/false/no) turns it off in every build.
 */
export const RECIPE_LIBRARY_ENABLED =
    !['off', '0', 'false', 'no'].includes(RECIPE_LIBRARY_SWITCH) &&
    (Boolean(import.meta.env.VITE_THEMEALDB_KEY?.trim()) || !import.meta.env.PROD);

export const MEALDB_API = `https://www.themealdb.com/api/json/v1/${MEALDB_KEY}`;

export type LibrarySearchBy = 'name' | 'ingredient';

/** A search result. Searching by ingredient returns only the name and photo. */
export interface LibraryMeal {
    id: string;
    title: string;
    photoUrl: string;
    category: string | null;
    area: string | null;
}

/** The full record, as TheMealDB returns it. */
type MealRecord = Record<string, string | null>;

async function getJson(path: string): Promise<{ meals: MealRecord[] | null | string }> {
    if (!RECIPE_LIBRARY_ENABLED) throw new Error('The recipe library is not turned on.');
    const res = await fetch(`${MEALDB_API}/${path}`);
    if (!res.ok) throw new Error(`The recipe library returned an error (${res.status}). Try again shortly.`);
    return res.json();
}

function toLibraryMeal(meal: MealRecord): LibraryMeal {
    return {
        id: String(meal.idMeal),
        title: String(meal.strMeal ?? '').trim(),
        photoUrl: String(meal.strMealThumb ?? ''),
        category: meal.strCategory ?? null,
        area: meal.strArea ?? null,
    };
}

/** Searches by dish name, or by a single main ingredient (e.g. "chicken breast"). */
export async function searchLibrary(query: string, by: LibrarySearchBy): Promise<LibraryMeal[]> {
    const q = query.trim();
    if (!q) return [];
    const path =
        by === 'name'
            ? `search.php?s=${encodeURIComponent(q)}`
            : `filter.php?i=${encodeURIComponent(q.toLowerCase().replace(/\s+/g, '_'))}`;
    const data = await getJson(path);
    // No matches come back as null, or sometimes as a string
    return Array.isArray(data.meals) ? data.meals.map(toLibraryMeal) : [];
}

/** The full recipe, for previewing and saving. */
export async function fetchLibraryMeal(id: string): Promise<MealRecord | null> {
    const data = await getJson(`lookup.php?i=${encodeURIComponent(id)}`);
    return Array.isArray(data.meals) ? data.meals[0] ?? null : null;
}

// ---------- Mapping into the recipe book's categories ----------

const COURSE_BY_CATEGORY: Record<string, Course> = {
    Breakfast: 'breakfast',
    Dessert: 'dessert',
    Side: 'side_dish',
    Starter: 'appetizer',
    Beef: 'main_course',
    Chicken: 'main_course',
    Goat: 'main_course',
    Lamb: 'main_course',
    Pasta: 'main_course',
    Pork: 'main_course',
    Seafood: 'main_course',
    Vegan: 'main_course',
    Vegetarian: 'main_course',
};

const CUISINE_BY_AREA: Record<string, Cuisine> = {
    American: 'american',
    Canadian: 'american',
    British: 'british_irish',
    Irish: 'british_irish',
    Italian: 'italian',
    French: 'french',
    Spanish: 'spanish',
    Portuguese: 'spanish',
    Greek: 'greek',
    Mexican: 'mexican',
    Jamaican: 'latin_american',
    Cuban: 'latin_american',
    Argentine: 'latin_american',
    Brazilian: 'latin_american',
    Peruvian: 'latin_american',
    Colombian: 'latin_american',
    Venezuelan: 'latin_american',
    Indian: 'indian',
    Pakistani: 'indian',
    Chinese: 'chinese',
    Japanese: 'japanese',
    'South Korean': 'korean',
    Thai: 'thai',
    Vietnamese: 'vietnamese',
    German: 'german',
    Austrian: 'german',
    Moroccan: 'middle_eastern',
    Egyptian: 'middle_eastern',
    Lebanese: 'middle_eastern',
    Turkish: 'middle_eastern',
    Syrian: 'middle_eastern',
    Israeli: 'middle_eastern',
    Iranian: 'middle_eastern',
    Tunisian: 'mediterranean',
    Croatian: 'mediterranean',
    Cypriot: 'mediterranean',
    Maltese: 'mediterranean',
};

/** Sentences with "step 1" markers, blank lines and Windows line endings, as one step per line. */
function stepsFrom(instructions: string): string {
    return instructions
        .replace(/\r/g, '')
        .split('\n')
        .map((line) => line.replace(/^\s*(step\s*\d+[:.)]?|\d+[.)])\s*/i, '').trim())
        .filter((line) => line.length > 0 && !/^step\s*\d+$/i.test(line))
        .join('\n');
}

/** A full library recipe, ready to fill the recipe form. */
export function draftFromLibrary(meal: MealRecord): RecipeDraft {
    const ingredients: { name: string; quantity: string }[] = [];
    for (let i = 1; i <= 20; i++) {
        const name = (meal[`strIngredient${i}`] ?? '').trim();
        if (!name) continue;
        ingredients.push({ name, quantity: (meal[`strMeasure${i}`] ?? '').trim() });
    }

    const category = meal.strCategory ?? '';
    const diets: Diet[] = category === 'Vegan' ? ['vegan', 'vegetarian'] : category === 'Vegetarian' ? ['vegetarian'] : [];
    const source = meal.strSource?.trim() || `https://www.themealdb.com/meal/${meal.idMeal}`;

    return {
        title: String(meal.strMeal ?? 'Library recipe').trim().slice(0, 120),
        description: null,
        course: COURSE_BY_CATEGORY[category] ?? null,
        cuisine: (meal.strArea && CUISINE_BY_AREA[meal.strArea]) || (meal.strArea ? 'other' : null),
        diets,
        servings: null,
        prepMinutes: null,
        cookMinutes: null,
        ingredients,
        instructions: stepsFrom(meal.strInstructions ?? '').slice(0, 10000),
        sourceUrl: /^https?:\/\//i.test(source) ? source : null,
        photoUrl: meal.strMealThumb ?? null,
    };
}
