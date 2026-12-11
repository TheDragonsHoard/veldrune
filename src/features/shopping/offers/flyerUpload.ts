import { shrinkImage } from '../../../lib/shrinkImage';
import { supabase } from '../../../lib/supabase';

/*
  A flyer's photo, kept in the household's own folder (flyer_storage_phase84b).

  The photo is still read on the phone, for free: this only keeps the picture
  the prices came from, so the household can look at it later and see what it
  read. Nothing here sends it to an outside service, and the bucket is private
  to the household whose id is its first folder.

  Deleting a flyer used to be the row's business. It is now the file's and the
  row's: the object goes first (the storage policy is the permission check),
  then delete_flyer_upload() removes the row and its prices. If the object
  can't be removed, the row stays, so nothing is left pointing at a photo no
  one can delete.
*/

/** Must match the bucket in flyer_storage_phase84b.sql. */
const BUCKET = 'flyer-uploads';
const MAX_BYTES = 10 * 1024 * 1024;
const KINDS = ['image/jpeg', 'image/png', 'image/webp'];

function checkPhoto(file: File): string | null {
    if (!KINDS.includes(file.type)) return 'Choose a JPEG, PNG or WebP photo of the flyer.';
    if (file.size === 0) return 'That photo looks empty. Try taking it again.';
    return null;
}

/**
 * Puts a flyer's photo in the household's folder and returns its path. Large
 * photos are shrunk first, but not past legibility: the point of keeping it is
 * to read the prices again.
 */
export async function uploadFlyerPhoto(householdId: string, original: File): Promise<string> {
    const problem = checkPhoto(original);
    if (problem) throw new Error(problem);

    const file = await shrinkImage(original, { maxDimension: 2400, overBytes: 900 * 1024 });
    if (!KINDS.includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP photo of the flyer.');
    if (file.size > MAX_BYTES) throw new Error('That photo is over 10 MB even after shrinking.');

    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${householdId}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
        contentType: file.type,
        upsert: false,
    });
    if (error) throw error;
    return path;
}

/** Removes one flyer's photo. Throws rather than leaving a row that points nowhere. */
export async function removeFlyerPhoto(path: string): Promise<void> {
    const { error } = await supabase.storage.from(BUCKET).remove([path]);
    if (error) throw error;
}
