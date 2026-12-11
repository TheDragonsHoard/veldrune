/*
  Keeps the household's Google calendar in line with Veldrune events.
    action 'sync':   sends one household event to the household calendar
    action 'remove': deletes the event from every Google calendar it reached
  The app calls 'sync' after creating an event and 'remove' before deleting one.
*/

import { serve } from '../_shared/serve.ts';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { deleteGoogleEvent, getAccessToken } from '../_shared/google.ts';
import { loadHouseholdConnection, pushEventToCalendar } from '../_shared/householdPush.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';

interface EventRow {
    id: string;
    household_id: string;
    title: string;
    starts_at: string;
    ends_at: string | null;
    created_by: string;
    scope: 'household' | 'unit' | 'person';
    source: 'veldrune' | 'google';
}

interface ConnectionRow {
    person_id: string;
    refresh_token: string;
    google_calendar_id: string;
}

/** Outcome of removing an event from one person's Google calendar. */
interface RemoveResult {
    personId: string;
    status: 'removed' | 'error';
    message?: string;
}

/** Outcome of sending an event to the household calendar. */
interface PushResult {
    status: 'synced' | 'skipped' | 'not_connected' | 'error';
    message?: string;
}

type AdminClient = SupabaseClient;

function messageOf(err: unknown): string {
    return err instanceof Error ? err.message : 'Unknown error.';
}

async function loadConnections(
    admin: AdminClient,
    personIds: string[],
): Promise<Map<string, ConnectionRow>> {
    if (personIds.length === 0) return new Map();

    const { data, error } = await admin
        .from('calendar_connections')
        .select('person_id, refresh_token, google_calendar_id')
        .in('person_id', personIds);
    if (error) throw error;

    return new Map((data ?? []).map((row) => [row.person_id, row as ConnectionRow]));
}

/** Removes the event from every Google calendar it reached, for every person. */
async function removeEverywhere(admin: AdminClient, eventId: string): Promise<RemoveResult[]> {
    const { data: links, error } = await admin
        .from('sync_links')
        .select('person_id, google_event_id')
        .eq('event_id', eventId);
    if (error) throw error;

    const linkRows = links ?? [];
    if (linkRows.length === 0) return [];

    const connections = await loadConnections(admin, linkRows.map((l) => l.person_id));
    const results: RemoveResult[] = [];

    for (const link of linkRows) {
        const personId = link.person_id as string;
        try {
            const conn = connections.get(personId);
            if (conn) {
                const token = await getAccessToken(conn.refresh_token);
                await deleteGoogleEvent(token, conn.google_calendar_id, link.google_event_id as string);
            }
            await admin
                .from('sync_links')
                .delete()
                .eq('event_id', eventId)
                .eq('person_id', personId);
            results.push({ personId, status: 'removed' });
        } catch (err) {
            results.push({ personId, status: 'error', message: messageOf(err) });
        }
    }

    return results;
}

/** Sends a household event to the household's Google calendar, creating or updating it. */
async function pushToHousehold(admin: AdminClient, event: EventRow): Promise<PushResult> {
    // Only household-wide events made in Veldrune go to the shared calendar.
    // Private and unit events stay off it, and Google events are already there.
    if (event.source !== 'veldrune' || event.scope !== 'household') {
        return { status: 'skipped' };
    }

    const conn = await loadHouseholdConnection(admin, event.household_id);
    if (!conn) return { status: 'not_connected' };

    try {
        const { data: link, error } = await admin
            .from('sync_links')
            .select('google_event_id')
            .eq('event_id', event.id)
            .eq('person_id', conn.person_id)
            .maybeSingle();
        if (error) throw error;

        const token = await getAccessToken(conn.refresh_token);
        await pushEventToCalendar(admin, conn, token, event, link?.google_event_id ?? null);
        return { status: 'synced' };
    } catch (err) {
        return { status: 'error', message: messageOf(err) };
    }
}

serve('google-calendar-push', async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }
    if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

    const authHeader = req.headers.get('Authorization');
    const jwt = authHeader?.replace('Bearer ', '');
    if (!authHeader || !jwt) return json({ error: 'Please sign in first.' }, 401);

    let input: { eventId?: unknown; action?: unknown };
    try {
        input = await req.json();
    } catch {
        return json({ error: 'Invalid request.' }, 400);
    }

    const eventId = typeof input.eventId === 'string' ? input.eventId : null;
    const action = input.action;
    if (!eventId || (action !== 'sync' && action !== 'remove')) {
        return json({ error: 'Invalid request.' }, 400);
    }

    const url = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Acts as the signed-in user, so RLS and permission checks use their own access
    const asUser = createClient(url, anonKey, {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false },
    });

    // Service role: reads tokens and sync links, used only after the checks below pass
    const admin: AdminClient = createClient(url, serviceKey, {
        auth: { persistSession: false },
    });

    // Remembered so a failure below can say which household and person
    let runContext: { household: string; person: string } | null = null;

    try {
        const { data: userData, error: userError } = await admin.auth.getUser(jwt);
        if (userError || !userData.user) return json({ error: 'Please sign in first.' }, 401);

        const { data: me } = await asUser
            .from('people')
            .select('id')
            .eq('user_id', userData.user.id)
            .maybeSingle();
        if (!me) return json({ error: 'No household profile found for this account.' }, 403);

        if (!(await takeRateLimit(admin, me.id as string, 'google_calendar_push', 240, 3600))) {
            return json(
                { error: "You've changed a lot of events this hour. Try again soon." },
                429,
            );
        }

        const { data: event } = await asUser
            .from('events')
            .select('id, household_id, title, starts_at, ends_at, created_by, scope, source')
            .eq('id', eventId)
            .maybeSingle();
        if (!event) return json({ error: 'Event not found, or you do not have access to it.' }, 404);

        const isCreator = event.created_by === me.id;
        runContext = { household: event.household_id as string, person: me.id as string };

        if (action === 'remove') {
            const { data: canContent } = await asUser.rpc('has_permission', {
                hid: event.household_id,
                perm: 'manage_content',
            });
            if (!isCreator && !canContent) {
                return json(
                    { error: 'Only the creator or someone with the Everyone\'s items permission can remove this event.' },
                    403,
                );
            }
            const results = await removeEverywhere(admin, event.id as string);
            await admin.rpc('log_calendar_sync', {
                p_household: runContext.household,
                p_person: runContext.person,
                p_kind: 'push',
                p_ok: true,
                p_fn: 'google-calendar-push',
            });
            return json({ results });
        }

        const { data: canCalendar } = await asUser.rpc('has_permission', {
            hid: event.household_id,
            perm: 'manage_calendar',
        });
        if (!isCreator && !canCalendar) {
            return json(
                { error: 'Only the creator or someone with the Calendar permission can send this event to Google.' },
                403,
            );
        }

        const result = await pushToHousehold(admin, event as EventRow);
        await admin.rpc('log_calendar_sync', {
            p_household: runContext.household,
            p_person: runContext.person,
            p_kind: 'push',
            p_ok: true,
            p_fn: 'google-calendar-push',
        });
        return json({ result });
    } catch (err) {
        console.error(err);
        if (runContext) {
            await admin.rpc('log_calendar_sync', {
                p_household: runContext.household,
                p_person: runContext.person,
                p_kind: 'push',
                p_ok: false,
                p_error: err instanceof Error ? err.message : String(err),
                p_fn: 'google-calendar-push',
            });
        }
        return json({ error: 'Something went wrong syncing this event.' }, 500);
    }
});
