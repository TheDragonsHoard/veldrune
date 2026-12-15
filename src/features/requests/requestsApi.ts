import { supabase } from '../../lib/supabase';
import { adminRpc } from '../admin/adminRpc';

/*
  Feature requests (stage4_feature_requests). Every read and write goes through
  the database functions: the tables are closed to direct access. The public
  board carries a title, a status and a vote count, never who asked or what
  they wrote.
*/

export type RequestStatus = 'new' | 'planned' | 'in_progress' | 'shipped' | 'declined';

export const REQUEST_STATUSES: { key: RequestStatus; label: string }[] = [
    { key: 'new', label: 'New' },
    { key: 'planned', label: 'Planned' },
    { key: 'in_progress', label: 'In progress' },
    { key: 'shipped', label: 'Shipped' },
    { key: 'declined', label: 'Declined' },
];

export const REQUEST_CATEGORIES: { key: string; label: string }[] = [
    { key: 'shopping', label: 'Shopping and lists' },
    { key: 'kitchen', label: 'Kitchen and recipes' },
    { key: 'calendar', label: 'Calendar' },
    { key: 'chores', label: 'Chores' },
    { key: 'pets', label: 'Pets' },
    { key: 'budget', label: 'Budget' },
    { key: 'health', label: 'Health and medicines' },
    { key: 'garden', label: 'Garden and plants' },
    { key: 'messages', label: 'Messages' },
    { key: 'account', label: 'Account and settings' },
    { key: 'other', label: 'Something else' },
];

export function requestStatusLabel(status: string): string {
    return REQUEST_STATUSES.find((s) => s.key === status)?.label ?? status;
}

export function requestCategoryLabel(category: string): string {
    return REQUEST_CATEGORIES.find((c) => c.key === category)?.label ?? category;
}

/** The screenshot limits the bucket enforces too. */
export const SCREENSHOT_MAX_BYTES = 2 * 1024 * 1024;
export const SCREENSHOT_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** Null when the file is fine, or the sentence saying why it isn't. */
export function screenshotProblem(file: { size: number; type: string }): string | null {
    if (!SCREENSHOT_TYPES.includes(file.type)) return 'Choose a PNG, JPEG or WebP picture.';
    if (file.size > SCREENSHOT_MAX_BYTES) return 'That picture is over 2 MB. Crop it or save it smaller.';
    return null;
}

export interface BoardRequest {
    id: string;
    title: string;
    status: RequestStatus;
    votes: number;
    my_vote: boolean;
    my_notify: boolean;
    created_at: string;
}

export interface MyRequest {
    id: string;
    title: string;
    description: string;
    category: string;
    status: RequestStatus;
    is_public: boolean;
    household_name: string | null;
    mine: boolean;
    votes: number;
    merged_into_title: string | null;
    has_screenshot: boolean;
    created_at: string;
    updated_at: string;
}

export interface RequestEvent {
    id: string;
    kind: 'status' | 'reply' | 'merge' | 'note';
    status: RequestStatus | null;
    body: string | null;
    created_at: string;
}

export interface SimilarRequest {
    id: string;
    title: string;
    status: RequestStatus;
    votes: number;
    my_vote: boolean;
}

const asNumber = <T extends { votes: number }>(row: T): T => ({ ...row, votes: Number(row.votes ?? 0) });

export async function fetchBoard(sort: 'top' | 'new', status: string): Promise<BoardRequest[]> {
    const rows = await adminRpc<BoardRequest[]>('public_feature_requests', {
        p_sort: sort,
        p_status: status || null,
        p_limit: 100,
        p_offset: 0,
    });
    return (rows ?? []).map(asNumber);
}

export async function fetchMyRequests(): Promise<MyRequest[]> {
    return ((await adminRpc<MyRequest[]>('my_feature_requests')) ?? []).map(asNumber);
}

export async function fetchRequestThread(id: string): Promise<RequestEvent[]> {
    return (await adminRpc<RequestEvent[]>('feature_request_thread', { p_request: id })) ?? [];
}

export async function fetchSimilarRequests(text: string): Promise<SimilarRequest[]> {
    if (text.trim().length < 4) return [];
    return ((await adminRpc<SimilarRequest[]>('similar_feature_requests', { p_text: text.trim() })) ?? []).map(asNumber);
}

export async function voteForRequest(id: string, vote: boolean, notify = true): Promise<number> {
    return Number(await adminRpc<number>('vote_feature_request', { p_request: id, p_vote: vote, p_notify: notify }));
}

/** Uploads to the person's own folder in the private bucket and returns the path. */
export async function uploadScreenshot(userId: string, file: File): Promise<string> {
    const problem = screenshotProblem(file);
    if (problem) throw new Error(problem);
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
        .from('request-screenshots')
        .upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    return path;
}

export async function removeScreenshots(paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    const { error } = await supabase.storage.from('request-screenshots').remove(paths);
    if (error) throw error;
}

export async function submitRequest(input: {
    householdId: string | null;
    title: string;
    description: string;
    category: string;
    isPublic: boolean;
    screenshotPath: string | null;
}): Promise<string> {
    return adminRpc<string>('submit_feature_request', {
        p_household: input.householdId,
        p_title: input.title.trim(),
        p_description: input.description.trim(),
        p_category: input.category,
        p_public: input.isPublic,
        p_screenshot_path: input.screenshotPath,
    });
}

/* ---- the admin inbox ---- */

export interface AdminRequest {
    id: string;
    title: string;
    description: string;
    category: string;
    status: RequestStatus;
    is_public: boolean;
    hidden: boolean;
    votes: number;
    author_email: string | null;
    household_name: string | null;
    merged_into: string | null;
    merged_into_title: string | null;
    screenshot_path: string | null;
    created_at: string;
    updated_at: string;
}

export async function fetchAdminRequests(status: string, search: string): Promise<AdminRequest[]> {
    const rows = await adminRpc<AdminRequest[]>('admin_feature_requests', {
        p_status: status || null,
        p_search: search.trim() || null,
        p_limit: 100,
    });
    return (rows ?? []).map(asNumber);
}

export async function fetchAdminRequestEvents(id: string): Promise<RequestEvent[]> {
    return (await adminRpc<RequestEvent[]>('admin_feature_request_events', { p_request: id })) ?? [];
}

/** Returns how many voters were told. */
export async function setRequestStatus(id: string, status: RequestStatus, reply: string, reason: string): Promise<number> {
    return Number(
        await adminRpc<number>('admin_feature_request_status', {
            p_request: id,
            p_status: status,
            p_reply: reply.trim() || null,
            p_reason: reason.trim(),
        }),
    );
}

export async function replyToRequest(id: string, body: string, internal: boolean, reason: string): Promise<void> {
    await adminRpc<string>('admin_feature_request_reply', {
        p_request: id,
        p_body: body.trim(),
        p_internal: internal,
        p_reason: reason.trim(),
    });
}

export async function mergeRequest(from: string, into: string, reason: string): Promise<number> {
    return Number(await adminRpc<number>('admin_feature_request_merge', { p_from: from, p_into: into, p_reason: reason.trim() }));
}

export async function hideRequest(id: string, hidden: boolean, reason: string): Promise<void> {
    await adminRpc<null>('admin_feature_request_hide', { p_request: id, p_hidden: hidden, p_reason: reason.trim() });
}

/** A link that works for one minute, so the picture never sits at a lasting address. */
export async function screenshotLink(path: string): Promise<string> {
    const { data, error } = await supabase.storage.from('request-screenshots').createSignedUrl(path, 60);
    if (error) throw error;
    return data.signedUrl;
}

export async function fetchExpiredScreenshots(): Promise<{ id: string; screenshot_path: string }[]> {
    return (await adminRpc<{ id: string; screenshot_path: string }[]>('admin_expired_request_screenshots')) ?? [];
}

/** Removes the files first, then forgets them, so a failed removal is tried again next time. */
export async function clearExpiredScreenshots(rows: { id: string; screenshot_path: string }[], reason: string): Promise<number> {
    await removeScreenshots(rows.map((row) => row.screenshot_path));
    return Number(
        await adminRpc<number>('admin_clear_request_screenshots', {
            p_requests: rows.map((row) => row.id),
            p_reason: reason.trim(),
        }),
    );
}
