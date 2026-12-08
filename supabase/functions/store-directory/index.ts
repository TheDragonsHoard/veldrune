/*
  store-directory: the grocery stores near a household, from OpenStreetMap
  (store_picker_phase73.sql, Dec 7, 2026).

  Shopping > Our stores asks this for the shops near the household's flyers
  ZIP (or else the garden's), or near a city or ZIP someone types. The
  browser never calls OpenStreetMap itself: the answer is kept in
  store_directory for 30 days per place, so a ZIP is asked about once a month
  however often the picker opens, and the services' usage rules (identify
  the app, go easy) are kept in one place.

    - Nominatim turns a ZIP or a place into a point (skipped when the ZIP is
      the garden's, whose point Veldrune already has).
    - Overpass lists the food shops within 10 miles of it, or 25 when that
      finds little (_shared/storeDirectory.ts reads the answer).

  Only the ZIP or the typed place leaves Veldrune. The data is OpenStreetMap's
  (© OpenStreetMap contributors, ODbL), credited where the app shows it.

  POST JSON, signed in:
    { householdId }           near the household's own ZIP
    { householdId, near }     near a ZIP or "City, ST" someone typed
  Answers { origin, from, places, fetchedAt, cached } or { origin: null, reason: 'no_zip' }.
*/
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';
import {
    areaKey,
    DIRECTORY_MAX_AGE_DAYS,
    ENOUGH_PLACES,
    NEAR_RADIUS_METRES,
    overpassQuery,
    parseNear,
    placesFromOverpass,
    WIDE_RADIUS_METRES,
    type DirectoryOrigin,
    type DirectoryPlace,
    type NearQuery,
} from '../_shared/storeDirectory.ts';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const OVERPASS = 'https://overpass-api.de/api/interpreter';
const USER_AGENT = 'Veldrune/1.0 (household app; store picker)';
const TIMEOUT_MS = 25_000;
/** Fresh looks (not answered from the cache) per person per hour. */
const LOOKS_PER_HOUR = 15;

type From = 'flyers' | 'garden' | 'typed';

interface HomeZip {
    zip: string;
    from: From;
    point: { lat: number; lon: number } | null;
}

/** The household's ZIP: the flyers', or else the garden's (with its point). */
async function homeZip(admin: SupabaseClient, householdId: string): Promise<HomeZip | null> {
    const [flipp, garden] = await Promise.all([
        admin.from('flipp_settings').select('zip').eq('household_id', householdId).maybeSingle(),
        admin.from('garden_settings').select('zip, lat, lon').eq('household_id', householdId).maybeSingle(),
    ]);
    const gardenPoint =
        typeof garden.data?.lat === 'number' && typeof garden.data?.lon === 'number'
            ? { lat: garden.data.lat, lon: garden.data.lon }
            : null;
    const flippZip = flipp.data?.zip as string | null | undefined;
    if (flippZip) {
        return { zip: flippZip, from: 'flyers', point: garden.data?.zip === flippZip ? gardenPoint : null };
    }
    if (garden.data?.zip) return { zip: garden.data.zip as string, from: 'garden', point: gardenPoint };
    return null;
}

/** A ZIP or place as a point, from Nominatim. Null when it isn't found. */
async function geocode(near: Exclude<NearQuery, null>): Promise<DirectoryOrigin | null> {
    const params = new URLSearchParams({ format: 'jsonv2', countrycodes: 'us', limit: '1', addressdetails: '1' });
    if (near.kind === 'zip') params.set('postalcode', near.zip);
    else params.set('q', near.text);
    const response = await fetch(`${NOMINATIM}?${params}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`The map service answered ${response.status}.`);
    const found = (await response.json()) as {
        lat?: string;
        lon?: string;
        display_name?: string;
        address?: { postcode?: string; city?: string; town?: string; village?: string; state?: string };
    }[];
    const first = found[0];
    const lat = Number(first?.lat);
    const lon = Number(first?.lon);
    if (!first || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const town = first.address?.city ?? first.address?.town ?? first.address?.village ?? null;
    const zip = near.kind === 'zip' ? near.zip : /^\d{5}/.exec(first.address?.postcode ?? '')?.[0] ?? null;
    const label =
        near.kind === 'zip'
            ? [near.zip, town, first.address?.state].filter(Boolean).join(', ')
            : [town ?? near.text, first.address?.state].filter(Boolean).join(', ');
    return { label: label.slice(0, 160), zip, lat, lon };
}

async function overpass(lat: number, lon: number, radius: number): Promise<DirectoryPlace[]> {
    const response = await fetch(OVERPASS, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ data: overpassQuery(lat, lon, radius) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`The store map answered ${response.status}.`);
    return placesFromOverpass(await response.json(), { lat, lon });
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

    let body: { householdId?: unknown; near?: unknown };
    try {
        body = await req.json();
    } catch {
        return json({ error: 'Expected JSON' }, 400);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const authorization = req.headers.get('Authorization') ?? '';
    if (!authorization) return json({ error: 'Not signed in' }, 401);
    const caller = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false },
    });
    const { data: who } = await caller.auth.getUser();
    const personId = who.user?.id;
    if (!personId) return json({ error: 'Not signed in' }, 401);

    const householdId = typeof body.householdId === 'string' ? body.householdId : '';
    if (!/^[0-9a-f-]{36}$/i.test(householdId)) return json({ error: 'No household' }, 400);
    // Row-level security answers whether this person belongs here at all
    const { data: household } = await caller.from('households').select('id').eq('id', householdId).maybeSingle();
    if (!household) return json({ error: 'Not your household' }, 403);

    const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false },
    });

    // Where to look: what was typed, or the household's own ZIP
    let near: Exclude<NearQuery, null>;
    let from: From;
    let knownPoint: { lat: number; lon: number } | null = null;
    if (body.near !== undefined && body.near !== null && body.near !== '') {
        const typed = parseNear(body.near);
        if (!typed) return json({ error: 'Enter a 5-digit ZIP code or a city and state, like "Hermitage, TN".' }, 400);
        near = typed;
        from = 'typed';
    } else {
        const home = await homeZip(admin, householdId);
        if (!home) return json({ origin: null, reason: 'no_zip', places: [] });
        near = { kind: 'zip', zip: home.zip };
        from = home.from;
        knownPoint = home.point;
    }

    const key = areaKey(near);
    const { data: kept } = await admin
        .from('store_directory')
        .select('label, zip, lat, lon, places, fetched_at')
        .eq('area_key', key)
        .maybeSingle();
    const maxAge = DIRECTORY_MAX_AGE_DAYS * 86_400_000;
    if (kept && Date.now() - Date.parse(kept.fetched_at) < maxAge) {
        return json({
            origin: { label: kept.label ?? '', zip: kept.zip, lat: kept.lat, lon: kept.lon },
            from,
            places: kept.places,
            fetchedAt: kept.fetched_at,
            cached: true,
        });
    }

    const allowed = await takeRateLimit(admin, personId, 'store-directory', LOOKS_PER_HOUR, 3600);
    if (!allowed) return json({ error: "You've looked up a lot of places this hour. Try again soon." }, 429);

    let origin: DirectoryOrigin | null;
    try {
        origin = await geocode(near);
        if (origin && knownPoint) origin = { ...origin, ...knownPoint };
    } catch {
        return json({ error: "The map service couldn't be reached. Try again in a moment." }, 502);
    }
    if (!origin) {
        return json({
            origin: null,
            reason: 'not_found',
            places: [],
            error:
                near.kind === 'zip'
                    ? `ZIP ${near.zip} wasn't found. Check it, or try a nearby one.`
                    : `"${near.text}" wasn't found. Try a city and state, like "Hermitage, TN", or a ZIP code.`,
        });
    }

    let places: DirectoryPlace[];
    try {
        places = await overpass(origin.lat, origin.lon, NEAR_RADIUS_METRES);
        if (places.length < ENOUGH_PLACES) places = await overpass(origin.lat, origin.lon, WIDE_RADIUS_METRES);
    } catch {
        return json({ error: "The store map couldn't be reached. Try again in a moment." }, 502);
    }

    const fetchedAt = new Date().toISOString();
    await admin.from('store_directory').upsert({
        area_key: key,
        label: origin.label,
        zip: origin.zip,
        lat: origin.lat,
        lon: origin.lon,
        places,
        fetched_at: fetchedAt,
    });

    return json({ origin, from, places, fetchedAt, cached: false });
});
