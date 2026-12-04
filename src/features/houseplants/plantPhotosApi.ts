import { useCallback } from 'react';
import { shrinkImage } from '../../lib/shrinkImage';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { checkPhoto } from '../kitchen/recipePhotosApi';
import { refreshHouseplants, updateHouseplant, type PlantPhoto } from './houseplantApi';

/*
  The household's own photos of its houseplants (plant_photos_phase53.sql): a
  dated timeline per plant, any of which can be the plant's cover in place of
  the library's stock photo. Files live in the private plant-photos bucket at
  <household>/<plant>/<random>.<ext>; the rows load with the plants
  (['houseplants', id]), and viewable links are signed for an hour.
*/

/** Must match the bucket in plant_photos_phase53.sql. */
const BUCKET = 'plant-photos';
const MAX_BYTES = 5 * 1024 * 1024;

const LINK_SECONDS = 60 * 60;
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

/** Uploads a photo of a plant (shrunk to 1600px when large) and records it. Returns its id. */
export async function addPlantPhoto(
    householdId: string,
    plantId: string,
    original: File,
    takenOn: string,
    caption: string,
): Promise<string> {
    const problem = checkPhoto(original);
    if (problem) throw new Error(problem);

    const file = await shrinkImage(original, { maxDimension: 1600, overBytes: 600 * 1024 });
    if (file.size > MAX_BYTES) throw new Error('That photo is over 5 MB even after shrinking.');

    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${householdId}/${plantId}/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (uploadError) throw uploadError;

    const me = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('houseplant_photos')
        .insert({
            household_id: householdId,
            plant_id: plantId,
            storage_path: path,
            taken_on: takenOn,
            caption: caption.trim() ? caption.trim() : null,
            created_by: me,
        })
        .select('id')
        .single();
    if (error) {
        await removePlantFiles([path]);
        throw error;
    }
    await refreshHouseplants(householdId);
    return data.id;
}

/** Changes a photo's caption and the day it was taken (whoever added it, or a manager). */
export async function updatePlantPhoto(householdId: string, id: string, takenOn: string, caption: string): Promise<void> {
    const { data, error } = await supabase
        .from('houseplant_photos')
        .update({ taken_on: takenOn, caption: caption.trim() ? caption.trim() : null })
        .eq('id', id)
        .select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Only the person who added this photo, or a manager, can change it.');
    await refreshHouseplants(householdId);
}

/** Deletes a photo and its file. If it was the cover, the plant goes back to its library photo. */
export async function deletePlantPhoto(householdId: string, photo: PlantPhoto): Promise<void> {
    const { data, error } = await supabase.from('houseplant_photos').delete().eq('id', photo.id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Only the person who added this photo, or a manager, can delete it.');
    await removePlantFiles([photo.storage_path]);
    await refreshHouseplants(householdId);
}

/** Makes one of the plant's photos its cover, or null for the library's photo again. */
export function setPlantCover(householdId: string, plantId: string, photoId: string | null): Promise<void> {
    return updateHouseplant(householdId, plantId, { cover_photo_id: photoId });
}

/** Deletes stored photo files. Failures are ignored, since this is cleanup. */
export async function removePlantFiles(paths: string[]): Promise<void> {
    if (!paths.length) return;
    await supabase.storage.from(BUCKET).remove(paths).catch(() => undefined);
}

// Signed links are cached so moving between the tab and a plant doesn't fetch them again
const linkCache = new Map<string, { url: string; expiresAt: number }>();

async function fetchPlantPhotoLinks(paths: string[]): Promise<Map<string, string>> {
    const now = Date.now();
    const links = new Map<string, string>();
    const missing: string[] = [];
    for (const path of paths) {
        const cached = linkCache.get(path);
        if (cached && cached.expiresAt - REFRESH_MARGIN_MS > now) links.set(path, cached.url);
        else missing.push(path);
    }
    if (missing.length) {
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

const NO_LINKS = new Map<string, string>();

/** Viewable links for plant photos, keyed by storage path. Nothing is fetched for no paths. */
export function usePlantPhotoLinks(paths: string[]): Map<string, string> {
    const sorted = [...new Set(paths)].sort();
    const joined = sorted.join('|');
    const load = useCallback(() => fetchPlantPhotoLinks(joined ? joined.split('|') : []), [joined]);
    const q = useAsyncData(['plant-photo-links', joined], load, undefined, { enabled: sorted.length > 0, staleTime: 30 * 60_000 });
    return q.data ?? NO_LINKS;
}
