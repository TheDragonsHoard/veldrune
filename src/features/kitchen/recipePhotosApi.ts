import { shrinkImage } from '../../lib/shrinkImage';
import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';

/** Must match the bucket in recipes_book_phase19.sql. */
const BUCKET = 'recipe-photos';
const MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PHOTO_ACCEPT = PHOTO_TYPES.join(',');

/** How long a photo link works, and how early to fetch a fresh one. */
const LINK_SECONDS = 60 * 60;
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

/**
 * What to do with a recipe's photo when its form is saved. 'url' copies a photo
 * from an import or the recipe library (a data URL, or an address that allows it).
 */
export type PhotoChange =
    | { kind: 'keep' }
    | { kind: 'set'; file: File }
    | { kind: 'url'; url: string }
    | { kind: 'clear' };

/** Downloads a photo from a data URL or a cross-origin-friendly address, as a File. */
async function fileFromUrl(url: string): Promise<File> {
    const res = await fetch(url);
    if (!res.ok) throw new Error("The photo couldn't be copied from that site.");
    const blob = await res.blob();
    const type = PHOTO_TYPES.includes(blob.type) ? blob.type : 'image/jpeg';
    const extension = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
    return new File([blob], `photo.${extension}`, { type });
}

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
    else if (change.kind === 'url') await setRecipePhoto(householdId, recipeId, await fileFromUrl(change.url));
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
        photo_path_input: sqlNull<string>(null),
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

// ---------- "We made it" photos ----------

export interface MadePhoto {
    id: string;
    recipe_id: string;
    person_id: string;
    storage_path: string;
    caption: string | null;
    created_at: string;
}

/** Household photos of one recipe, newest first. */
export async function fetchMadePhotos(recipeId: string): Promise<MadePhoto[]> {
    const { data, error } = await supabase
        .from('recipe_made_photos')
        .select('id, recipe_id, person_id, storage_path, caption, created_at')
        .eq('recipe_id', recipeId)
        .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as MadePhoto[];
}

/** How many household photos each recipe has, for the book's cards. */
export async function fetchMadeCounts(householdId: string): Promise<Map<string, number>> {
    const { data, error } = await supabase
        .from('recipe_made_photos')
        .select('recipe_id')
        .eq('household_id', householdId);
    if (error) throw error;

    const counts = new Map<string, number>();
    for (const row of (data ?? []) as { recipe_id: string }[]) {
        counts.set(row.recipe_id, (counts.get(row.recipe_id) ?? 0) + 1);
    }
    return counts;
}

/** Uploads your photo of a recipe you made, with an optional caption. Large photos are shrunk to 1600px. */
export async function addMadePhoto(
    householdId: string,
    recipeId: string,
    original: File,
    caption: string,
): Promise<void> {
    const problem = checkPhoto(original);
    if (problem) throw new Error(problem);

    const file = await shrinkImage(original, { maxDimension: 1600, overBytes: 600 * 1024 });
    if (file.size > MAX_BYTES) throw new Error('That photo is over 5 MB even after shrinking.');

    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${householdId}/${recipeId}/made/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, { contentType: file.type, upsert: false });
    if (uploadError) throw uploadError;

    const { error } = await supabase.rpc('add_made_photo', {
        recipe_id_input: recipeId,
        path_input: path,
        caption_input: caption,
    });
    if (error) {
        await removePhotoFile(path);
        throw error;
    }
}

/** Removes a household photo. The file stays if the photo is the recipe's cover. */
export async function deleteMadePhoto(photoId: string): Promise<void> {
    const { data: path, error } = await supabase.rpc('delete_made_photo', { photo_id_input: photoId });
    if (error) throw error;
    if (path) await removePhotoFile(path as string);
}

/** Makes a household photo the recipe's cover. For people who can edit the recipe. */
export async function setCoverFromPhoto(recipeId: string, path: string): Promise<void> {
    const { data: previous, error } = await supabase.rpc('set_recipe_photo', {
        recipe_id_input: recipeId,
        photo_path_input: path,
    });
    if (error) throw error;
    if (previous) await removePhotoFile(previous as string);
}

/** Calls onChange when a household photo is added to or removed from this recipe. */
export function subscribeToMadePhotos(recipeId: string, onChange: () => void): () => void {
    const channel = supabase
        .channel(`recipe-made:${recipeId}:${crypto.randomUUID()}`)
        .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'recipe_made_photos', filter: `recipe_id=eq.${recipeId}` },
            onChange,
        )
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'recipe_made_photos' }, onChange)
        .subscribe();

    return () => {
        void supabase.removeChannel(channel);
    };
}
