/**
 * Scales a photo down in the browser before upload, to save storage and bandwidth.
 * The result is a JPEG at most maxDimension pixels on its long side. Files that are
 * already small, can't be decoded, or don't get smaller are returned unchanged.
 */
export async function shrinkImage(
    file: File,
    options: { maxDimension: number; overBytes: number; quality?: number },
): Promise<File> {
    if (file.size <= options.overBytes) return file;

    try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, options.maxDimension / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();

        const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/jpeg', options.quality ?? 0.85),
        );
        if (!blob || blob.size >= file.size) return file;

        const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
        return new File([blob], name, { type: 'image/jpeg' });
    } catch {
        // If the browser can't decode it, send the original
        return file;
    }
}
