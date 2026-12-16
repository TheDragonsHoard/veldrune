import { serve } from '../_shared/serve.ts';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { verifyState } from '../_shared/state.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';
import { googleRedirectUri } from '../_shared/googleRedirect.ts';

type AdminClient = SupabaseClient;
type Outcome = 'connected' | 'error' | 'denied';

function redirectToApp(outcome: Outcome): Response {
    const appUrl = Deno.env.get('APP_URL')!;
    return Response.redirect(`${appUrl}/app?calendar=${outcome}`, 302);
}

/** Removes the previous host's imported events and connection for this household. */
async function releasePreviousHost(
    admin: AdminClient,
    householdId: string,
    previousPersonId: string,
): Promise<void> {
    const { data: links, error: linksError } = await admin
        .from('sync_links')
        .select('event_id')
        .eq('person_id', previousPersonId);
    if (linksError) throw linksError;

    const eventIds = (links ?? []).map((l) => l.event_id as string);
    if (eventIds.length > 0) {
        const { error } = await admin
            .from('events')
            .delete()
            .eq('household_id', householdId)
            .eq('source', 'google')
            .in('id', eventIds);
        if (error) throw error;
    }

    const { error: linkError } = await admin
        .from('sync_links')
        .delete()
        .eq('person_id', previousPersonId);
    if (linkError) throw linkError;

    const { error: connError } = await admin
        .from('calendar_connections')
        .delete()
        .eq('person_id', previousPersonId);
    if (connError) throw connError;
}

serve('google-calendar-callback', async (req) => {
    const url = new URL(req.url);
    const code = url.searchParams.get('code');
    const stateParam = url.searchParams.get('state');

    if (url.searchParams.get('error')) return redirectToApp('denied');
    if (!code || !stateParam) return redirectToApp('error');

    try {
        const { personId, householdId } = await verifyState(
            stateParam,
            Deno.env.get('STATE_SECRET')!,
        );

        const admin = createClient(
            Deno.env.get('SUPABASE_URL')!,
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
            { auth: { persistSession: false } },
        );

        // Rate-limited per person: the state names them, so a repeat can't loop
        if (!(await takeRateLimit(admin, personId, 'google_calendar_callback', 10, 3600))) {
            return redirectToApp('error');
        }

        const redirectUri = googleRedirectUri(Deno.env.get('SUPABASE_URL')!, Deno.env.get('GOOGLE_REDIRECT_URI'));

        // Exchange the one-time code for tokens
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                code,
                client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
                client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
                redirect_uri: redirectUri,
                grant_type: 'authorization_code',
            }),
        });
        if (!tokenRes.ok) {
            throw new Error(`Token exchange failed: ${await tokenRes.text()}`);
        }
        const tokens = (await tokenRes.json()) as {
            access_token: string;
            refresh_token?: string;
        };
        if (!tokens.refresh_token) {
            throw new Error('Google did not return a refresh token.');
        }

        // Read the Google address from the user-info endpoint
        const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
            headers: { Authorization: `Bearer ${tokens.access_token}` },
        });
        if (!infoRes.ok) {
            throw new Error(`Could not read the Google account: ${await infoRes.text()}`);
        }
        const info = (await infoRes.json()) as { email?: string };
        if (!info.email) throw new Error('Google did not return an email address.');

        // One synced calendar per household: replace any previous host's calendar
        const { data: previous, error: previousError } = await admin
            .from('calendar_connections')
            .select('person_id')
            .eq('household_id', householdId)
            .neq('person_id', personId)
            .maybeSingle();
        if (previousError) throw previousError;
        if (previous) {
            await releasePreviousHost(admin, householdId, previous.person_id as string);
        }

        const { error: upsertError } = await admin.from('calendar_connections').upsert(
            {
                person_id: personId,
                household_id: householdId,
                google_email: info.email,
                google_calendar_id: 'primary',
                refresh_token: tokens.refresh_token,
                sync_token: null,
                connected_at: new Date().toISOString(),
            },
            { onConflict: 'person_id' },
        );
        if (upsertError) throw upsertError;

        return redirectToApp('connected');
    } catch (err) {
        console.error(err);
        return redirectToApp('error');
    }
});
