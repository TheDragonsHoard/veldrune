import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';

export interface CalendarEvent {
    id: string;
    household_id: string;
    title: string;
    starts_at: string;
    ends_at: string | null;
    created_by: string;
    source: 'veldrune' | 'google';
}

export interface NewEvent {
    householdId: string;
    title: string;
    startsAt: string;
    endsAt: string | null;
}

export interface HouseholdMember {
    person_id: string;
    display_name: string;
    has_calendar: boolean;
}

export interface EventShare {
    event_id: string;
    person_id: string;
}

export interface SyncResult {
    personId: string;
    status: 'synced' | 'removed' | 'not_connected' | 'error';
    message?: string;
}

export interface PullResult {
    created: number;
    updated: number;
    removed: number;
}

/** Events for one household, earliest first. RLS limits what comes back. */
export async function fetchEvents(householdId: string): Promise<CalendarEvent[]> {
    const { data, error } = await supabase
        .from('events')
        .select('id, household_id, title, starts_at, ends_at, created_by, source')
        .eq('household_id', householdId)
        .order('starts_at');
    if (error) throw error;
    return data ?? [];
}

/** The signed-in user's row in people. */
export async function fetchMyPersonId(): Promise<string> {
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

export async function fetchHouseholdMembers(householdId: string): Promise<HouseholdMember[]> {
    const { data, error } = await supabase.rpc('household_members_calendar_status', {
        hid: householdId,
    });
    if (error) throw error;
    return (data ?? []) as HouseholdMember[];
}

export async function fetchEventShares(eventIds: string[]): Promise<EventShare[]> {
    if (eventIds.length === 0) return [];
    const { data, error } = await supabase
        .from('event_shares')
        .select('event_id, person_id')
        .in('event_id', eventIds);
    if (error) throw error;
    return data ?? [];
}

export async function createEvent(input: NewEvent): Promise<void> {
    const personId = await fetchMyPersonId();
    const { error } = await supabase.from('events').insert({
        household_id: input.householdId,
        scope: 'household',
        title: input.title,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
        created_by: personId,
    });
    if (error) throw error;
}

async function readFunctionError(error: unknown): Promise<string> {
    if (error instanceof FunctionsHttpError) {
        const body = (await error.context.json().catch(() => null)) as { error?: string } | null;
        return body?.error ?? error.message;
    }
    return error instanceof Error ? error.message : 'Something went wrong.';
}

async function invokeCalendarPush(
    eventId: string,
    action: 'sync' | 'remove',
): Promise<SyncResult[]> {
    const { data, error } = await supabase.functions.invoke<{ results?: SyncResult[] }>(
        'google-calendar-push',
        { body: { eventId, action } },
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
    return data ?? { created: 0, updated: 0, removed: 0 };
}

/** Adds or removes one person's share, then pushes the change to Google. */
export async function setEventShare(
    eventId: string,
    personId: string,
    shared: boolean,
): Promise<SyncResult[]> {
    if (shared) {
        const { error } = await supabase
            .from('event_shares')
            .insert({ event_id: eventId, person_id: personId });
        if (error) throw error;
    } else {
        const { error } = await supabase
            .from('event_shares')
            .delete()
            .eq('event_id', eventId)
            .eq('person_id', personId);
        if (error) throw error;
    }

    return invokeCalendarPush(eventId, 'sync');
}

/** Removes the event from every Google calendar it reached, then deletes it in Veldrune. */
export async function deleteEvent(id: string): Promise<void> {
    const results = await invokeCalendarPush(id, 'remove');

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
