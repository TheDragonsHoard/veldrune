import { serve } from '../_shared/serve.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { getAccessToken } from '../_shared/google.ts';
import { listGoogleEvents, type GoogleEvent } from '../_shared/googlePull.ts';
import { pushEventToCalendar } from '../_shared/householdPush.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';

const DAY = 24 * 60 * 60 * 1000;
const WINDOW_BACK_DAYS = 30;
const WINDOW_AHEAD_DAYS = 180;

interface EventRange {
    starts_at: string;
    ends_at: string | null;
    all_day: boolean;
}

/** Converts a Google event's start and end into Veldrune timestamps. */
function toRange(ge: GoogleEvent): EventRange | null {
    if (ge.start?.dateTime) {
        return {
            starts_at: new Date(ge.start.dateTime).toISOString(),
            ends_at: ge.end?.dateTime ? new Date(ge.end.dateTime).toISOString() : null,
            all_day: false,
        };
    }
    if (ge.start?.date) {
        // All-day events are stored on their dates at midnight UTC and flagged,
        // so the app reads the date rather than converting to local time.
        // Google's end date is exclusive.
        return {
            starts_at: `${ge.start.date}T00:00:00Z`,
            ends_at: ge.end?.date ? `${ge.end.date}T00:00:00Z` : null,
            all_day: true,
        };
    }
    return null;
}

serve('google-calendar-pull', async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }
    if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '');
    if (!jwt) return json({ error: 'Please sign in first.' }, 401);

    const admin = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
        { auth: { persistSession: false } },
    );

    try {
        const { data: userData, error: userError } = await admin.auth.getUser(jwt);
        if (userError || !userData.user) return json({ error: 'Please sign in first.' }, 401);

        const { data: person } = await admin
            .from('people')
            .select('id')
            .eq('user_id', userData.user.id)
            .maybeSingle();
        if (!person) return json({ error: 'Create a household first.' }, 400);

        // Opened often, the sync stops until the window passes and says why
        if (!(await takeRateLimit(admin, person.id, 'google_calendar_pull', 120, 3600))) {
            return json({ error: 'The calendar synced a lot this hour. Try again soon.' }, 429);
        }

        const { data: conn } = await admin
            .from('calendar_connections')
            .select('refresh_token, google_calendar_id, household_id')
            .eq('person_id', person.id)
            .maybeSingle();

        // Not connected: nothing to sync
        if (!conn || !conn.household_id) {
            return json({ created: 0, updated: 0, removed: 0, pushed: 0 });
        }

        // Only someone who still holds the Calendar permission can sync
        const { data: allowed, error: permError } = await admin.rpc('person_has_permission', {
            pid: person.id,
            hid: conn.household_id,
            perm: 'manage_calendar',
        });
        if (permError) throw permError;
        if (!allowed) {
            return json({ error: 'You no longer have the Calendar permission for this household.' }, 403);
        }

        let accessToken: string;
        try {
            accessToken = await getAccessToken(conn.refresh_token);
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Google access failed.';
            await admin.rpc('log_calendar_sync', {
                p_household: conn.household_id,
                p_person: person.id,
                p_kind: 'pull',
                p_ok: false,
                p_error: message,
                p_fn: 'google-calendar-pull',
            });
            // The person has to reconnect, so this is their move, not a broken server
            return json({ error: message }, 409);
        }

        const now = Date.now();
        const windowStart = new Date(now - WINDOW_BACK_DAYS * DAY).toISOString();
        const windowEnd = new Date(now + WINDOW_AHEAD_DAYS * DAY).toISOString();
        const googleEvents = await listGoogleEvents(
            accessToken,
            conn.google_calendar_id,
            windowStart,
            windowEnd,
        );

        const { data: links, error: linksError } = await admin
            .from('sync_links')
            .select('event_id, google_event_id, remote_updated_at')
            .eq('person_id', person.id);
        if (linksError) throw linksError;

        const linkByGoogleId = new Map(
            (links ?? []).map((l) => [l.google_event_id as string, l.event_id as string]),
        );
        const seenAt = new Map((links ?? []).map((l) => [l.google_event_id as string, (l.remote_updated_at as string | null) ?? null]));

        /** Changed in Google since Veldrune last wrote or read it (a few seconds' grace for clocks). */
        const changedInGoogle = (ge: { id: string; updated?: string }) => {
            const last = seenAt.get(ge.id);
            if (!ge.updated || !last) return true;
            return Date.parse(ge.updated) > Date.parse(last) + 5_000;
        };
        const remember = async (eventId: string, updated: string | undefined) => {
            if (!updated) return;
            const { error } = await admin
                .from('sync_links')
                .update({ remote_updated_at: updated })
                .eq('event_id', eventId)
                .eq('person_id', person.id);
            if (error) throw error;
        };

        const result = { created: 0, updated: 0, removed: 0, pushed: 0 };

        for (const ge of googleEvents) {
            const existingId = linkByGoogleId.get(ge.id);

            // Deleted in Google: remove the Veldrune copy. This covers events imported
            // from Google and household events Veldrune pushed there. It's checked first
            // because Google's deleted entries may carry only the id, not the
            // veldruneEventId marker, so the sync link decides which event it was.
            // Only household events are touched; unit and personal events are never pushed.
            if (ge.status === 'cancelled') {
                if (existingId) {
                    const { data: deleted, error } = await admin
                        .from('events')
                        .delete()
                        .eq('id', existingId)
                        .eq('household_id', conn.household_id)
                        .eq('scope', 'household')
                        .select('id');
                    if (error) throw error;
                    result.removed += deleted?.length ?? 0;
                }
                continue;
            }

            const pushedHere = Boolean(ge.extendedProperties?.private?.veldruneEventId);
            // Pushed from Veldrune by another connection, or before links were kept: leave it
            if (pushedHere && !existingId) continue;
            // Unchanged since Veldrune last saw it
            if (existingId && !changedInGoogle(ge)) continue;

            const range = toRange(ge);
            if (!range) continue;
            const title = ge.summary?.trim() || '(No title)';

            // Already here: take Google's changes. That covers events imported from Google
            // and (Dec 4, 2026) household events Veldrune pushed and someone then edited in
            // Google: a new title, time or day comes back. Veldrune doesn't edit events
            // after creating them, so Google's version is always the latest.
            if (existingId) {
                const { data: changed, error } = await admin
                    .from('events')
                    .update({
                        title,
                        starts_at: range.starts_at,
                        ends_at: range.ends_at,
                        all_day: range.all_day,
                    })
                    .eq('id', existingId)
                    .eq('household_id', conn.household_id)
                    .or(pushedHere ? 'and(source.eq.veldrune,scope.eq.household)' : 'source.eq.google')
                    .select('id');
                if (error) throw error;
                await remember(existingId, ge.updated);
                result.updated += changed?.length ?? 0;
                continue;
            }

            // New in Google: import it for the whole household
            const { data: created, error: insertError } = await admin
                .from('events')
                .insert({
                    household_id: conn.household_id,
                    scope: 'household',
                    scope_ref: null,
                    source: 'google',
                    title,
                    starts_at: range.starts_at,
                    ends_at: range.ends_at,
                    all_day: range.all_day,
                    created_by: person.id,
                })
                .select('id')
                .single();
            if (insertError) throw insertError;

            const { error: linkError } = await admin.from('sync_links').insert({
                event_id: created.id,
                person_id: person.id,
                google_event_id: ge.id,
                remote_updated_at: ge.updated ?? null,
            });
            if (linkError) throw linkError;

            result.created++;
        }

        // Catch up: household events made in Veldrune that haven't reached Google yet,
        // such as ones added before the calendar was connected or whose push failed.
        // A failure here is logged and retried on the next sync rather than failing the pull.
        const linkedEventIds = new Set((links ?? []).map((l) => l.event_id as string));
        const { data: localEvents, error: localError } = await admin
            .from('events')
            .select('id, title, starts_at, ends_at')
            .eq('household_id', conn.household_id)
            .eq('source', 'veldrune')
            .eq('scope', 'household')
            .gte('starts_at', windowStart)
            .lte('starts_at', windowEnd);
        if (localError) throw localError;

        const hostConn = {
            person_id: person.id as string,
            refresh_token: conn.refresh_token as string,
            google_calendar_id: conn.google_calendar_id as string,
        };
        for (const event of localEvents ?? []) {
            if (linkedEventIds.has(event.id)) continue;
            try {
                await pushEventToCalendar(admin, hostConn, accessToken, event, null);
                result.pushed++;
            } catch (err) {
                console.error(`Could not send event ${event.id} to Google:`, err);
            }
        }

        await admin
            .from('calendar_connections')
            .update({ last_synced_at: new Date().toISOString() })
            .eq('person_id', person.id);

        await admin.rpc('log_calendar_sync', {
            p_household: conn.household_id,
            p_person: person.id,
            p_kind: 'pull',
            p_ok: true,
            p_fn: 'google-calendar-pull',
        });

        // A resync an admin asked for is done the moment a pull succeeds
        await admin
            .from('calendar_resync_requests')
            .update({ done_at: new Date().toISOString() })
            .eq('household_id', conn.household_id)
            .is('done_at', null);

        return json(result);
    } catch (err) {
        console.error(err);
        return json({ error: 'Something went wrong syncing the calendar.' }, 500);
    }
});
