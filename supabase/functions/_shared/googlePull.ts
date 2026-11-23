/*
  Reads events from Google Calendar. Server-side only.
*/

const CALENDAR_API = 'https://www.googleapis.com/calendar/v3/calendars';

export interface GoogleEvent {
    id: string;
    status?: string;
    summary?: string;
    updated?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
    extendedProperties?: { private?: Record<string, string> };
}

/**
 * Lists events in a time window. Cancelled events are included so that
 * deletions in Google can be detected and mirrored.
 */
export async function listGoogleEvents(
    accessToken: string,
    calendarId: string,
    timeMin: string,
    timeMax: string,
): Promise<GoogleEvent[]> {
    const events: GoogleEvent[] = [];
    let pageToken: string | undefined;

    do {
        const params = new URLSearchParams({
            timeMin,
            timeMax,
            singleEvents: 'true',
            showDeleted: 'true',
            maxResults: '250',
        });
        if (pageToken) params.set('pageToken', pageToken);

        const res = await fetch(
            `${CALENDAR_API}/${encodeURIComponent(calendarId)}/events?${params}`,
            { headers: { Authorization: `Bearer ${accessToken}` } },
        );

        if (!res.ok) {
            console.error('Google Calendar list failed:', await res.text());
            throw new Error(`Google Calendar returned an error (${res.status}).`);
        }

        const data = (await res.json()) as { items?: GoogleEvent[]; nextPageToken?: string };
        events.push(...(data.items ?? []));
        pageToken = data.nextPageToken;
    } while (pageToken);

    return events;
}
