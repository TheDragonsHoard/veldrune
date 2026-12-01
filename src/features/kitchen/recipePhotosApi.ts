import { shrinkImage } from '../../lib/shrinkImage';
import { supabase } from '../../lib/supabase';

/** Must match the bucket in recipes_book_phase19.sql. */
const BUCKET = 'recipe-photos';
const MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PHOTO_ACCEPT = PHOTO_TYPES.join(',');

/** How long a photo link works, and how early to fetch a fresh one. */
const LINK_SECONDS = 60 * 60;
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

/** What to do with a recipe's photo when its form is saved. */
export type PhotoChange = { kind: 'keep' } | { kind: 'set'; file: File } | { kind: 'clear' };

/**
 * Applies a photo change after the recipe itself has been saved.
 * Throws if the photo couldn't be saved; the recipe is already saved by then.
 */
export async function applyPhotoChange(
    householdId: string,
    recipeId: string,
    change: PhotoChange,
): Promise<void> {
    if (change.kind === 'set') await setRecipePhoto(householdId, recipeId, change.file);
    else if (change.kind === 'clear') await clearRecipePhoto(recipeId);
}

/** A reason the photo can't be used, or null if it's fine. */
export function checkPhoto(file: File): string | null {
    if (!PHOTO_TYPES.includes(file.type)) {
        return 'Use a JPEG, PNG or WebP photo. iPhone photos can be shared as JPEG from the Photos app.';
    }
    return null;
}

/**
 * Uploads a photo for a recipe and makes it the recipe's photo. The previous photo
 * file is removed. Large photos are shrunk to 1600px first.
 */
export async function setRecipePhoto(householdId: string, recipeId: string, original: File): Promise<void> {
    const problem = checkPhoto(original);
    if (problem) throw new Error(problem);

    const file = await shrinkImage(original, { maxDimension: 1600, overBytes: 600 * 1024 });
    if (file.size > MAX_BYTES) throw new Error('That photo is over 5 MB even after shrinking.');

    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${householdId}/${recipeId}/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, { contentType: file.type, upsert: false });
    if (uploadError) throw uploadError;

    const { data: previous, error } = await supabase.rpc('set_recipe_photo', {
        recipe_id_input: recipeId,
        photo_path_input: path,
    });
    if (error) {
        await removePhotoFile(path);
        throw error;
    }
    if (previous) await removePhotoFile(previous as string);
}

/** Removes a recipe's photo. */
export async function clearRecipePhoto(recipeId: string): Promise<void> {
    const { data: previous, error } = await supabase.rpc('set_recipe_photo', {
        recipe_id_input: recipeId,
        photo_path_input: null,
    });
    if (error) throw error;
    if (previous) await removePhotoFile(previous as string);
}

/** Deletes a stored photo file. Failures are ignored, since this is cleanup. */
export async function removePhotoFile(path: string): Promise<void> {
    await supabase.storage.from(BUCKET).remove([path]).catch(() => undefined);
}

// Signed links are cached so revisiting the book doesn't fetch them again
const linkCache = new Map<string, { url: string; expiresAt: number }>();

/** Viewable links for recipe photos, keyed by path. */
export async function fetchPhotoLinks(paths: string[]): Promise<Map<string, string>> {
    const now = Date.now();
    const links = new Map<string, string>();
    const missing: string[] = [];

    for (const path of new Set(paths)) {
        const cached = linkCache.get(path);
        if (cached && cached.expiresAt - REFRESH_MARGIN_MS > now) links.set(path, cached.url);
        else missing.push(path);
    }

    if (missing.length > 0) {
        const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(missing, LINK_SECONDS);
        if (error) throw error;
        for (const row of data ?? []) {
            if (row.path && row.signedUrl) {
                links.set(row.path, row.signedUrl);
                linkCache.set(row.path, { url: row.signedUrl, expiresAt: now + LINK_SECONDS * 1000 });
            }
        }
    }

    return links;
}
