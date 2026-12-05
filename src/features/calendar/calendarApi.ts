import { FunctionsHttpError } from '@supabase/supabase-js';
import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';

export interface CalendarEvent {
    id: string;
    household_id: string;
    title: string;
    starts_at: string;
    ends_at: string | null;
    /** All-day events are stored at midnight UTC on their dates; read the date, not local time. */
    all_day: boolean;
    created_by: string;
    source: 'veldrune' | 'google';
    /** Set when the event is a health appointment added from the journal. */
    health_person_id: string | null;
}

export interface NewEvent {
    householdId: string;
    title: string;
    startsAt: string;
    endsAt: string | null;
    /** Set by an appointment added from the health journal: who it is for. */
    healthPersonId?: string | null;
}

/** Outcome of removing an event from one person's Google calendar. */
export interface RemoveResult {
    personId: string;
    status: 'removed' | 'error';
    message?: string;
}

/** Outcome of sending a new event to the household's Google calendar. */
export interface PushResult {
    status: 'synced' | 'skipped' | 'not_connected' | 'error';
    message?: string;
}

export interface PullResult {
    created: number;
    updated: number;
    removed: number;
    /** Household events sent to Google during the sync because they hadn't reached it yet. */
    pushed: number;
}

/** Events for one household, earliest first. RLS limits what comes back. */
export async function fetchEvents(householdId: string): Promise<CalendarEvent[]> {
    const { data, error } = await supabase
        .from('events')
        .select('id, household_id, title, starts_at, ends_at, all_day, created_by, source, health_person_id')
        .eq('household_id', householdId)
        .order('starts_at');
    if (error) throw error;
    // source is plain text in the generated types; the table's check limits it to these two
    return (data ?? []) as CalendarEvent[];
}

/**
 * The signed-in user's row in people. Cached for the whole sign-in, since it never
 * changes while signed in; the cache is cleared when the person changes.
 */
export function fetchMyPersonId(): Promise<string> {
    return queryClient.fetchQuery({
        queryKey: ['me', 'person-id'],
        queryFn: loadMyPersonId,
        staleTime: Infinity,
    });
}

async function loadMyPersonId(): Promise<string> {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) throw userError;
    if (!userData.user) throw new Error('You need to sign in again.');

    const { data, error } = await supabase
        .from('people')
        .select('id')
        .eq('user_id', userData.user.id)
        .single();
    if (error) throw error;
    return data.id;
}

export async function fetchIsAdmin(householdId: string): Promise<boolean> {
    const { data, error } = await supabase.rpc('is_active_admin', { hid: householdId });
    if (error) throw error;
    return Boolean(data);
}

/**
 * Saves the event, then sends it to the household's Google calendar.
 * The event is kept even if Google can't be reached; the next calendar sync retries it.
 */
export async function createEvent(input: NewEvent): Promise<PushResult> {
    const personId = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('events')
        .insert({
            household_id: input.householdId,
            scope: 'household',
            title: input.title,
            starts_at: input.startsAt,
            ends_at: input.endsAt,
            created_by: personId,
        })
        .select('id')
        .single();
    if (error) throw error;

    try {
        return await sendEventToGoogle(data.id);
    } catch (err) {
        return { status: 'error', message: err instanceof Error ? err.message : undefined };
    }
}

/**
 * Adds a household event and returns its id, for callers that keep other
 * records pointing at it (the health journal's appointments). The Google push
 * is best-effort, exactly as in createEvent.
 */
export async function createAppointment(input: NewEvent): Promise<string> {
    const personId = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('events')
        .insert({
            household_id: input.householdId,
            scope: 'household',
            title: input.title,
            starts_at: input.startsAt,
            ends_at: input.endsAt,
            health_person_id: input.healthPersonId ?? null,
            created_by: personId,
        })
        .select('id')
        .single();
    if (error) throw error;
    try {
        await sendEventToGoogle(data.id);
    } catch {
        // Kept for the next calendar sync, as createEvent does.
    }
    return data.id;
}

/** Changes the title or time of an event you made, and tells Google. */
export async function updateAppointment(id: string, input: { title: string; startsAt: string }): Promise<PushResult> {
    const { error } = await supabase
        .from('events')
        .update({ title: input.title, starts_at: input.startsAt })
        .eq('id', id);
    if (error) throw error;
    try {
        return await sendEventToGoogle(id);
    } catch {
        return { status: 'error' };
    }
}

async function readFunctionError(error: unknown): Promise<string> {
    if (error instanceof FunctionsHttpError) {
        const body = (await error.context.json().catch(() => null)) as { error?: string } | null;
        return body?.error ?? error.message;
    }
    return error instanceof Error ? error.message : 'Something went wrong.';
}

/** Sends one household event to the household's Google calendar. */
async function sendEventToGoogle(eventId: string): Promise<PushResult> {
    const { data, error } = await supabase.functions.invoke<{ result?: PushResult }>(
        'google-calendar-push',
        { body: { eventId, action: 'sync' } },
    );
    if (error) throw new Error(await readFunctionError(error));
    return data?.result ?? { status: 'skipped' };
}

/** Removes one event from every Google calendar it reached. */
async function removeEventFromGoogle(eventId: string): Promise<RemoveResult[]> {
    const { data, error } = await supabase.functions.invoke<{ results?: RemoveResult[] }>(
        'google-calendar-push',
        { body: { eventId, action: 'remove' } },
    );
    if (error) throw new Error(await readFunctionError(error));
    return data?.results ?? [];
}

/** Pulls the signed-in user's Google events into Veldrune. */
export async function syncMyGoogleCalendar(): Promise<PullResult> {
    const { data, error } = await supabase.functions.invoke<PullResult>(
        'google-calendar-pull',
        { body: {} },
    );
    if (error) throw new Error(await readFunctionError(error));
    return { created: 0, updated: 0, removed: 0, pushed: 0, ...data };
}

/** Removes the event from every Google calendar it reached, then deletes it in Veldrune. */
export async function deleteEvent(id: string): Promise<void> {
    const results = await removeEventFromGoogle(id);

    // If any Google removal failed, keep the event so nothing is left orphaned
    const failed = results.find((r) => r.status === 'error');
    if (failed) {
        throw new Error(
            `The event couldn't be removed from a Google calendar, so it was kept. ${failed.message ?? ''}`.trim(),
        );
    }

    const { error } = await supabase.from('events').delete().eq('id', id);
    if (error) throw error;
}

/**
 * The signed-in person's id as data, sharing fetchMyPersonId()'s cache entry.
 * It must not call fetchMyPersonId(): a query can't await its own key.
 */
export function useMyPersonId() {
    return useAsyncData(['me', 'person-id'], loadMyPersonId, undefined, { staleTime: Infinity });
}
