/*
  Sends Veldrune events to the household's Google calendar. Server-side only.
  Used by google-calendar-push (one event, right after it changes) and by
  google-calendar-pull (catches up on events that haven't reached Google yet).
*/

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { upsertGoogleEvent, type VeldruneEvent } from './google.ts';

export interface HouseholdConnection {
    person_id: string;
    refresh_token: string;
    google_calendar_id: string;
}

/** The household's connected Google calendar, or null if the host hasn't connected one. */
export async function loadHouseholdConnection(
    admin: SupabaseClient,
    householdId: string,
): Promise<HouseholdConnection | null> {
    const { data, error } = await admin
        .from('calendar_connections')
        .select('person_id, refresh_token, google_calendar_id')
        .eq('household_id', householdId)
        .maybeSingle();
    if (error) throw error;
    return (data as HouseholdConnection | null) ?? null;
}

/**
 * Creates the event on the household calendar, or updates the copy already there,
 * then records the link so later changes and deletions reach the same Google event.
 */
export async function pushEventToCalendar(
    admin: SupabaseClient,
    conn: HouseholdConnection,
    accessToken: string,
    event: VeldruneEvent,
    existingGoogleId: string | null,
): Promise<void> {
    const google = await upsertGoogleEvent(
        accessToken,
        conn.google_calendar_id,
        existingGoogleId,
        event,
    );

    const { error } = await admin.from('sync_links').upsert(
        {
            event_id: event.id,
            person_id: conn.person_id,
            google_event_id: google.id,
            // Google's time for this version; a pull applies only changes made after it
            remote_updated_at: google.updated ?? new Date().toISOString(),
        },
        { onConflict: 'event_id,person_id' },
    );
    if (error) throw error;
}
