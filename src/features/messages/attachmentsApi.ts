import { supabase } from '../../lib/supabase';

/** Must match the bucket and limits in messaging_attachments_phase16.sql. */
export const ATTACHMENT_BUCKET = 'message-attachments';
export const MAX_FILES = 4;
export const MAX_BYTES = 10 * 1024 * 1024;

export const ALLOWED_TYPES = [
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/heic',
    'image/heif',
    'application/pdf',
    'text/plain',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

/** For the file picker's accept attribute. */
export const ACCEPT = ALLOWED_TYPES.join(',');

/** Photos larger than this are scaled down before upload. */
const SHRINK_OVER_BYTES = 1.5 * 1024 * 1024;
const MAX_DIMENSION = 2048;

/** How long a link to a file works. */
const LINK_SECONDS = 60 * 60;

export interface Attachment {
    id: string;
    storage_path: string;
    file_name: string;
    mime_type: string;
    size_bytes: number;
}

export interface UploadedFile {
    path: string;
    name: string;
}

/** Images the browser can show inline. HEIC usually can't, so it's offered as a download. */
export function isPreviewableImage(mime: string): boolean {
    return ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(mime);
}

export function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** A reason the files can't be sent, or null if they're fine. */
export function checkFiles(files: File[]): string | null {
    if (files.length > MAX_FILES) return `Attach up to ${MAX_FILES} files per message.`;
    for (const file of files) {
        if (!ALLOWED_TYPES.includes(file.type)) {
            return `${file.name} can't be attached. Use a photo, PDF, text, Word or Excel file.`;
        }
        if (file.size > MAX_BYTES && !shrinkable(file)) {
            return `${file.name} is ${formatSize(file.size)}. Files can be up to ${formatSize(MAX_BYTES)}.`;
        }
    }
    return null;
}

function shrinkable(file: File): boolean {
    return file.type === 'image/jpeg' || file.type === 'image/webp';
}

/** Scales a large JPEG or WebP photo down to at most 2048px, saved as JPEG. Other files pass through. */
async function prepareFile(file: File): Promise<File> {
    if (!shrinkable(file) || file.size <= SHRINK_OVER_BYTES) return file;

    try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();

        const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/jpeg', 0.85),
        );
        if (!blob || blob.size >= file.size) return file;

        const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
        return new File([blob], name, { type: 'image/jpeg' });
    } catch {
        // If the browser can't decode it, send the original
        return file;
    }
}

/** A storage-safe version of a file name. The original name is kept for display. */
function safeName(name: string): string {
    const cleaned = name.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '');
    return (cleaned || 'file').slice(-100);
}

/**
 * Uploads files into the conversation's folder. If any upload fails, the ones
 * already uploaded are removed and the error is thrown.
 */
export async function uploadFiles(conversationId: string, files: File[]): Promise<UploadedFile[]> {
    const uploaded: UploadedFile[] = [];
    try {
        for (const original of files) {
            const file = await prepareFile(original);
            if (file.size > MAX_BYTES) {
                throw new Error(`${original.name} is still over ${formatSize(MAX_BYTES)} after shrinking.`);
            }

            const path = `${conversationId}/${crypto.randomUUID()}/${safeName(file.name)}`;
            const { error } = await supabase.storage
                .from(ATTACHMENT_BUCKET)
                .upload(path, file, { contentType: file.type, upsert: false });
            if (error) throw error;

            uploaded.push({ path, name: original.name });
        }
        return uploaded;
    } catch (err) {
        await removeFiles(uploaded.map((u) => u.path));
        throw err;
    }
}

/** Deletes files you uploaded. Failures are ignored, since this is cleanup. */
export async function removeFiles(paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    await supabase.storage.from(ATTACHMENT_BUCKET).remove(paths).catch(() => undefined);
}

/** The attachments on one message. */
export async function fetchAttachments(messageId: string): Promise<Attachment[]> {
    const { data, error } = await supabase
        .from('message_attachments')
        .select('id, storage_path, file_name, mime_type, size_bytes')
        .eq('message_id', messageId)
        .order('created_at');
    if (error) throw error;
    return (data ?? []) as Attachment[];
}

/** Short-lived links to view each file, keyed by storage path. */
export async function fetchViewLinks(paths: string[]): Promise<Map<string, string>> {
    if (paths.length === 0) return new Map();
    const { data, error } = await supabase.storage
        .from(ATTACHMENT_BUCKET)
        .createSignedUrls(paths, LINK_SECONDS);
    if (error) throw error;

    const links = new Map<string, string>();
    for (const row of data ?? []) {
        if (row.path && row.signedUrl) links.set(row.path, row.signedUrl);
    }
    return links;
}

/** A short-lived link that downloads the file under its original name. */
export async function fetchDownloadLink(attachment: Attachment): Promise<string> {
    const { data, error } = await supabase.storage
        .from(ATTACHMENT_BUCKET)
        .createSignedUrl(attachment.storage_path, LINK_SECONDS, { download: attachment.file_name });
    if (error) throw error;
    return data.signedUrl;
}
