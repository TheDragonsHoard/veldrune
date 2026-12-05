import { FunctionsHttpError } from '@supabase/supabase-js';
import { asRows, sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { fetchMyPersonId } from '../calendar/calendarApi';
import type { Cuisine, Diet } from './categories';
import { setRecipeBook } from './booksApi';
import type { Course } from './courses';
import { removePhotoFile } from './recipePhotosApi';

export type PantryLocation = 'pantry' | 'fridge' | 'freezer';
export type RecipeStatus = 'to_try' | 'house';

export interface PantryItem {
    id: string;
    name: string;
    quantity: number;
    unit: string;
    low_at: number | null;
    location: PantryLocation;
    expires_on: string | null;
    added_by: string | null;
    /** Set when stocked by scanning (pantry_barcodes_phase30.sql). */
    barcode: string | null;
    brand: string | null;
    /** The store it came from. */
    store_id: string | null;
    image_url: string | null;
}

export interface NewPantryItem {
    householdId: string;
    name: string;
    quantity: number;
    unit: string;
    lowAt: number | null;
    location: PantryLocation;
    expiresOn: string | null;
}

export interface Recipe {
    id: string;
    title: string;
    status: RecipeStatus;
    course: Course | null;
    servings: number | null;
    instructions: string | null;
    source_url: string | null;
    created_by: string | null;
    created_at: string;
    /** A line or two that introduces the dish. */
    description: string | null;
    cuisine: Cuisine | null;
    diets: Diet[];
    prep_minutes: number | null;
    cook_minutes: number | null;
    /** Storage path in the recipe-photos bucket. */
    photo_path: string | null;
    /** The recipe this one was adapted from, if it's a variation. */
    based_on_id: string | null;
    /** The household's recipe book it sits in, if any. */
    book_id: string | null;
}

/** Total time, or null if neither prep nor cook time is known. */
export function totalMinutes(recipe: Recipe): number | null {
    if (recipe.prep_minutes === null && recipe.cook_minutes === null) return null;
    return (recipe.prep_minutes ?? 0) + (recipe.cook_minutes ?? 0);
}

export interface RecipeIngredient {
    recipe_id: string;
    name: string;
    quantity: string | null;
    position: number;
}

export interface NewRecipe {
    householdId: string;
    title: string;
    status: RecipeStatus;
    course: Course | null;
    servings: number | null;
    instructions: string;
    ingredients: { name: string; quantity: string }[];
    sourceUrl: string | null;
    description: string | null;
    cuisine: Cuisine | null;
    diets: Diet[];
    prepMinutes: number | null;
    cookMinutes: number | null;
    /** Set when saving a variation of another recipe. */
    basedOnId?: string | null;
    /** The book to file it in, if any. */
    bookId: string | null;
}

export interface ImportedRecipe {
    title: string;
    servings: number | null;
    ingredients: { name: string; quantity: string }[];
    instructions: string;
    sourceUrl: string;
    description?: string | null;
    prepMinutes?: number | null;
    cookMinutes?: number | null;
    /** The recipe's photo as a data URL, when the site has one the importer could fetch. */
    imageData?: string | null;
}

/**
 * A recipe ready to fill the form, from a web import or the recipe library.
 * Nothing is saved until the person presses Save.
 */
export interface RecipeDraft {
    title: string;
    description: string | null;
    course: Course | null;
    cuisine: Cuisine | null;
    diets: Diet[];
    servings: number | null;
    prepMinutes: number | null;
    cookMinutes: number | null;
    ingredients: { name: string; quantity: string }[];
    instructions: string;
    sourceUrl: string | null;
    /** A photo to copy into the book: a data URL, or an address the browser can fetch. */
    photoUrl: string | null;
}

export function draftFromImport(recipe: ImportedRecipe): RecipeDraft {
    return {
        title: recipe.title,
        description: recipe.description ?? null,
        course: null,
        cuisine: null,
        diets: [],
        servings: recipe.servings,
        prepMinutes: recipe.prepMinutes ?? null,
        cookMinutes: recipe.cookMinutes ?? null,
        ingredients: recipe.ingredients,
        instructions: recipe.instructions,
        sourceUrl: recipe.sourceUrl,
        photoUrl: recipe.imageData ?? null,
    };
}

/** What happened to each ingredient when a recipe was added to the shopping list. */
export interface ShoppingAddResult {
    added: number;
    inPantry: number;
    alreadyListed: number;
    /** Added for only the amount the pantry is short. Included in added. */
    partlyStocked: number;
}

// ---------- Pantry ----------

export async function fetchPantry(householdId: string): Promise<PantryItem[]> {
    const { data, error } = await supabase
        .from('pantry_items')
        .select('id, name, quantity, unit, low_at, location, expires_on, added_by, barcode, brand, store_id, image_url')
        .eq('household_id', householdId)
        .order('name');
    if (error) throw error;
    return (data ?? []) as PantryItem[];
}

export async function addPantryItem(input: NewPantryItem): Promise<void> {
    const personId = await fetchMyPersonId();
    const { error } = await supabase.from('pantry_items').insert({
        household_id: input.householdId,
        name: input.name.trim(),
        quantity: input.quantity,
        unit: input.unit.trim() || 'each',
        low_at: input.lowAt,
        location: input.location,
        expires_on: input.expiresOn,
        added_by: personId,
    });
    if (error) throw error;
}

export async function setPantryQuantity(itemId: string, quantity: number): Promise<void> {
    const { error } = await supabase
        .from('pantry_items')
        .update({ quantity, updated_at: new Date().toISOString() })
        .eq('id', itemId);
    if (error) throw error;
}

export async function deletePantryItem(itemId: string): Promise<void> {
    const { error } = await supabase.from('pantry_items').delete().eq('id', itemId);
    if (error) throw error;
}

// ---------- Recipes ----------

const RECIPE_COLUMNS =
    'id, title, status, course, servings, instructions, source_url, created_by, created_at, ' +
    'description, cuisine, diets, prep_minutes, cook_minutes, photo_path, based_on_id, book_id';

export async function fetchRecipes(householdId: string): Promise<Recipe[]> {
    const { data, error } = await supabase
        .from('recipes')
        .select(RECIPE_COLUMNS)
        .eq('household_id', householdId)
        .order('title');
    if (error) throw error;
    return asRows<Recipe>(data);
}

export async function fetchRecipeIngredients(recipeIds: string[]): Promise<RecipeIngredient[]> {
    if (recipeIds.length === 0) return [];
    const { data, error } = await supabase
        .from('recipe_ingredients')
        .select('recipe_id, name, quantity, position')
        .in('recipe_id', recipeIds)
        .order('position');
    if (error) throw error;
    return (data ?? []) as RecipeIngredient[];
}

/** Saves a new recipe, or a variation when basedOnId is set. Returns its id. */
export async function saveRecipe(input: NewRecipe): Promise<string> {
    const { data, error } = await supabase.rpc('save_recipe', {
        hid: input.householdId,
        title_input: input.title,
        status_input: input.status,
        servings_input: sqlNull(input.servings),
        instructions_input: input.instructions,
        ingredients_input: input.ingredients,
        source_url_input: sqlNull(input.sourceUrl),
        course_input: sqlNull(input.course),
        description_input: sqlNull(input.description),
        cuisine_input: sqlNull(input.cuisine),
        diets_input: input.diets,
        prep_minutes_input: sqlNull(input.prepMinutes),
        cook_minutes_input: sqlNull(input.cookMinutes),
        based_on_input: sqlNull(input.basedOnId ?? null),
    });
    if (error) throw error;
    const id = data as string;
    if (input.bookId) await setRecipeBook(id, input.bookId);
    return id;
}

/** Replaces every field of a recipe, including its ingredient list and details. */
export async function updateRecipe(recipeId: string, input: NewRecipe): Promise<void> {
    const { error } = await supabase.rpc('update_recipe', {
        recipe_id_input: recipeId,
        title_input: input.title,
        status_input: input.status,
        servings_input: sqlNull(input.servings),
        instructions_input: input.instructions,
        ingredients_input: input.ingredients,
        source_url_input: sqlNull(input.sourceUrl),
        course_input: sqlNull(input.course),
        description_input: sqlNull(input.description),
        cuisine_input: sqlNull(input.cuisine),
        diets_input: input.diets,
        prep_minutes_input: sqlNull(input.prepMinutes),
        cook_minutes_input: sqlNull(input.cookMinutes),
        details_provided_input: true,
    });
    if (error) throw error;
    await setRecipeBook(recipeId, input.bookId);
}

export async function setRecipeStatus(recipeId: string, status: RecipeStatus): Promise<void> {
    const { error } = await supabase.from('recipes').update({ status }).eq('id', recipeId);
    if (error) throw error;
}

export async function setRecipeCourse(recipeId: string, course: Course | null): Promise<void> {
    const { error } = await supabase.from('recipes').update({ course }).eq('id', recipeId);
    if (error) throw error;
}

/** Deletes the recipe, then its photo file. Its comments go with it. */
export async function deleteRecipe(recipe: Pick<Recipe, 'id' | 'photo_path'>): Promise<void> {
    const { error } = await supabase.from('recipes').delete().eq('id', recipe.id);
    if (error) throw error;
    if (recipe.photo_path) await removePhotoFile(recipe.photo_path);
}

/**
 * Adds the recipe's out-of-stock ingredients to the shopping list.
 * Ingredients already in the pantry, or already on the list, are skipped.
 */
export async function addRecipeToShopping(
    recipeId: string,
    storeId: string | null,
): Promise<ShoppingAddResult> {
    const { data, error } = await supabase.rpc('add_recipe_to_shopping', {
        recipe_id_input: recipeId,
        store_id_input: sqlNull(storeId),
    });
    if (error) throw error;

    // partly_stocked arrived with pantry_units_phase21.sql
    const row = (data as { added: number; in_pantry: number; already_listed: number; partly_stocked?: number }[] | null)?.[0];
    return {
        added: row?.added ?? 0,
        inPantry: row?.in_pantry ?? 0,
        alreadyListed: row?.already_listed ?? 0,
        partlyStocked: row?.partly_stocked ?? 0,
    };
}

async function readFunctionError(error: unknown): Promise<string> {
    if (error instanceof FunctionsHttpError) {
        const body = (await error.context.json().catch(() => null)) as { error?: string } | null;
        return body?.error ?? error.message;
    }
    return error instanceof Error ? error.message : 'Something went wrong.';
}

/** Reads a recipe from a web page. Nothing is saved until the person presses Save. */
export async function importRecipeFromUrl(url: string): Promise<ImportedRecipe> {
    const { data, error } = await supabase.functions.invoke<{ recipe: ImportedRecipe }>(
        'import-recipe',
        { body: { url: url.trim() } },
    );
    if (error) throw new Error(await readFunctionError(error));
    if (!data?.recipe) throw new Error('No recipe came back from that page.');
    return data.recipe;
}
