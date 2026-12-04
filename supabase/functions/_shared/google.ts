/*
  Google Calendar helpers for server functions. Nothing here runs in the browser.
*/

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3/calendars';

export interface VeldruneEvent {
    id: string;
    title: string;
    starts_at: string;
    ends_at: string | null;
}

/** Trades a stored refresh token for a short-lived access token. */
export async function getAccessToken(refreshToken: string): Promise<string> {
    const res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
            client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
            refresh_token: refreshToken,
            grant_type: 'refresh_token',
        }),
    });

    if (!res.ok) {
        console.error('Token refresh failed:', await res.text());
        throw new Error('Google access has expired. That person needs to reconnect their calendar.');
    }

    const data = (await res.json()) as { access_token: string };
    return data.access_token;
}

function toGoogleEvent(event: VeldruneEvent) {
    const start = new Date(event.starts_at);
    const end = event.ends_at
        ? new Date(event.ends_at)
        : new Date(start.getTime() + 60 * 60 * 1000);

    return {
        summary: event.title,
        start: { dateTime: start.toISOString() },
        end: { dateTime: end.toISOString() },
        // Stores our id on the Google event, so the pull step can match them later
        extendedProperties: { private: { veldruneEventId: event.id } },
    };
}

async function googleFailure(res: Response): Promise<Error> {
    console.error(`Google Calendar API ${res.status}:`, await res.text());
    return new Error(`Google Calendar returned an error (${res.status}).`);
}

/** Creates the event, or updates it if it already exists. Returns the Google event id. */
export async function upsertGoogleEvent(
    accessToken: string,
    calendarId: string,
    existingId: string | null,
    event: VeldruneEvent,
): Promise<{ id: string; updated: string | null }> {
    const base = `${CALENDAR_API}/${encodeURIComponent(calendarId)}/events`;
    // Google's own "last changed" time, so a later pull can tell an edit made in Google
    const read = async (res: Response) => {
        const body = (await res.json()) as { id: string; updated?: string };
        return { id: body.id, updated: body.updated ?? null };
    };
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    const body = JSON.stringify(toGoogleEvent(event));

    if (existingId) {
        const res = await fetch(`${base}/${encodeURIComponent(existingId)}`, {
            method: 'PUT',
            headers,
            body,
        });
        if (res.ok) return read(res);

        // 404 or 410 means the event was deleted in Google. Recreate it below.
        if (res.status !== 404 && res.status !== 410) throw await googleFailure(res);
    }

    const res = await fetch(base, { method: 'POST', headers, body });
    if (!res.ok) throw await googleFailure(res);
    return read(res);
}

/** Deletes a Google event. An event that's already gone counts as deleted. */
export async function deleteGoogleEvent(
    accessToken: string,
    calendarId: string,
    googleEventId: string,
): Promise<void> {
    const url = `${CALENDAR_API}/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(googleEventId)}`;
    const res = await fetch(url, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok && res.status !== 404 && res.status !== 410) throw await googleFailure(res);
}
