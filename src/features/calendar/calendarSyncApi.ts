import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';

export interface CalendarStatus {
    google_email: string;
    last_synced_at: string | null;
}

/** The signed-in user's connected calendar, or null. The refresh token is never returned. */
export async function fetchCalendarStatus(): Promise<CalendarStatus | null> {
    const { data, error } = await supabase.rpc('my_calendar_status');
    if (error) throw error;
    const rows = data as CalendarStatus[];
    return rows[0] ?? null;
}

async function readFunctionError(error: unknown): Promise<string> {
    if (error instanceof FunctionsHttpError) {
        const body = (await error.context.json().catch(() => null)) as { error?: string } | null;
        return body?.error ?? error.message;
    }
    return error instanceof Error ? error.message : 'Something went wrong.';
}

/** Asks the server for a Google sign-in URL. Only the household host gets one. */
export async function startGoogleConnect(): Promise<string> {
    const { data, error } = await supabase.functions.invoke<{ url?: string }>(
        'google-calendar-connect',
    );
    if (error) throw new Error(await readFunctionError(error));
    if (!data?.url) throw new Error('Could not start the Google connection.');
    return data.url;
}

/** Removes the household calendar and its imported events. */
export async function disconnectCalendar(): Promise<void> {
    const { error } = await supabase.rpc('disconnect_calendar');
    if (error) throw error;
}
