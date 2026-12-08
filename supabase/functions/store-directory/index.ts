/*
  store-directory: the grocery stores near a household, from OpenStreetMap
  (store_picker_phase73.sql, Dec 7, 2026; the household's radius and opening
  hours with one_location_phase74).

  Shopping > Our stores asks this for the shops within the household's radius
  of its ZIP (Manage > Household location), or of a city or ZIP someone types.
  The browser never calls OpenStreetMap itself: the answer is kept in
  store_directory for 30 days per place and radius, so a ZIP is asked about
  once a month however often the picker opens, and the services' usage rules
  (identify the app, go easy) are kept in one place.

    - Nominatim turns a ZIP or a place into a point (skipped when the ZIP is
      the household's, whose point Veldrune already has).
    - Overpass lists the food shops within the household's radius of it, with
      their opening hours when the map has them. It does not widen the search
      behind the household's back: a radius is what was asked for.

  Only the ZIP or the typed place leaves Veldrune. The data is OpenStreetMap's
  (© OpenStreetMap contributors, ODbL), credited where the app shows it.

  POST JSON, signed in:
    { householdId }           within the household's radius of its ZIP
    { householdId, near }     within that radius of a ZIP or "City, ST"
  Answers { origin, from, places, radius, fetchedAt, cached }
       or { origin: null, reason: 'no_zip', places: [] }.
*/
import { serve } from '../_shared/serve.ts';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';
import { readPhoton, readZippopotam, readZippopotamCity } from '../_shared/zipLookup.ts';
import {
    areaKey,
    DEFAULT_RADIUS_MILES,
    DIRECTORY_MAX_AGE_DAYS,
    overpassQuery,
    parseNear,
    placesFromOverpass,
    radiusMetres,
    type DirectoryOrigin,
    type DirectoryPlace,
    type NearQuery,
} from '../_shared/storeDirectory.ts';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const ZIP_API = 'https://api.zippopotam.us';
const PHOTON = 'https://photon.komoot.io/api';
// The public Overpass instances, tried in turn, keyless: when one is at
// capacity the next one answers. The main instance turns a request away with a
// 502 when every query worker is busy (which passes in a moment, so it is tried
// three times); the French community's instance carries the whole planet and
// answered a 25-mile query on Dec 8, 2026 when the main one was saturated.
// (kumi and private.coffee answered "No such file or directory
// /opt/osm/db/osm3s_osm_base" that day, and mail.ru a 504, so none are used.)
const OVERPASS_ENDPOINTS = [
    { url: 'https://overpass-api.de/api/interpreter', attempts: 3 },
    { url: 'https://overpass.openstreetmap.fr/api/interpreter', attempts: 2 },
];
/** Longer than the map services get: a query queue is worth waiting in. */
const OVERPASS_TIMEOUT_MS = 20_000;
const USER_AGENT = 'Veldrune/1.0 (household app; store picker)';
const TIMEOUT_MS = 25_000;
/** Fresh looks (not answered from the cache) per person per hour. */
const LOOKS_PER_HOUR = 15;

type From = 'flyers' | 'garden' | 'typed';

interface HomePlace {
    zip: string;
    /** The readable name saved with the location ("37203, Nashville, Tennessee"). */
    label: string | null;
    from: Exclude<From, 'typed'>;
    point: { lat: number; lon: number } | null;
    radiusMiles: number;
}

/**
 * The household's own place: the location row set in Manage (which the garden
 * also reads), or, for a household that only turned flyers on before setting
 * one, the flyers ZIP.
 */
async function homePlace(admin: SupabaseClient, householdId: string): Promise<HomePlace | null> {
    const [location, flipp] = await Promise.all([
        admin
            .from('garden_settings')
            .select('zip, lat, lon, radius_miles, place_label')
            .eq('household_id', householdId)
            .maybeSingle(),
        admin.from('flipp_settings').select('zip').eq('household_id', householdId).maybeSingle(),
    ]);
    const point =
        typeof location.data?.lat === 'number' && typeof location.data?.lon === 'number'
            ? { lat: location.data.lat, lon: location.data.lon }
            : null;
    const radiusMiles =
        typeof location.data?.radius_miles === 'number' ? location.data.radius_miles : DEFAULT_RADIUS_MILES;

    if (location.data?.zip) {
        return {
            zip: location.data.zip as string,
            label: (location.data.place_label as string | null) ?? null,
            from: 'garden',
            point,
            radiusMiles,
        };
    }
    const flyersZip = flipp.data?.zip as string | null | undefined;
    if (flyersZip) return { zip: flyersZip, label: null, from: 'flyers', point: null, radiusMiles };
    return null;
}

/** What one geocoder said: its point, or why it gave none. */
interface Look {
    origin: DirectoryOrigin | null;
    problem: string | null;
}

/** A ZIP's point from Zippopotam (free, no key). Unknown ZIPs are normal, not problems. */
async function zippopotam(zip: string): Promise<Look> {
    try {
        const response = await fetch(`${ZIP_API}/us/${zip}`, {
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (response.status === 404) return { origin: null, problem: null };
        if (!response.ok) return { origin: null, problem: `zippopotam answered ${response.status}` };
        const place = readZippopotam(await response.json(), zip);
        if (!place) return { origin: null, problem: 'zippopotam had no usable point' };
        return { origin: { label: place.label ?? zip, zip, lat: place.lat, lon: place.lon }, problem: null };
    } catch (err) {
        return { origin: null, problem: `zippopotam: ${err instanceof Error ? err.message : 'failed'}` };
    }
}

/** "City, ST", for Zippopotam's per-state city lookup. */
const CITY_STATE = /^(.*?),\s*([A-Za-z]{2})$/;

/**
 * A typed place from Zippopotam's city lookup (free, no key): "Hermitage, TN"
 * as the middle of the town's ZIPs. A ZIP or a bare city is left to the other
 * services, which may know it.
 */
async function zippopotamCity(text: string): Promise<Look> {
    const parts = CITY_STATE.exec(text.trim());
    if (!parts) return { origin: null, problem: null };
    const city = parts[1].trim();
    const state = parts[2].toUpperCase();
    try {
        const response = await fetch(`${ZIP_API}/us/${state}/${encodeURIComponent(city)}`, {
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (response.status === 404) return { origin: null, problem: null };
        if (!response.ok) return { origin: null, problem: `zippopotam answered ${response.status}` };
        const place = readZippopotamCity(await response.json(), city, state);
        if (!place) return { origin: null, problem: 'zippopotam had no usable point' };
        return { origin: { label: place.label ?? `${city}, ${state}`, zip: place.zip, lat: place.lat, lon: place.lon }, problem: null };
    } catch (err) {
        return { origin: null, problem: `zippopotam: ${err instanceof Error ? err.message : 'failed'}` };
    }
}

/** A typed place from Photon (komoot's OpenStreetMap search, free, no key). */
async function photon(text: string): Promise<Look> {
    try {
        const response = await fetch(`${PHOTON}?q=${encodeURIComponent(text)}&limit=1&lang=en`, {
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) return { origin: null, problem: `photon answered ${response.status}` };
        const place = readPhoton(await response.json());
        if (!place) return { origin: null, problem: 'photon had no usable point' };
        return { origin: { label: place.label ?? text, zip: place.zip, lat: place.lat, lon: place.lon }, problem: null };
    } catch (err) {
        return { origin: null, problem: `photon: ${err instanceof Error ? err.message : 'failed'}` };
    }
}

/**
 * A ZIP or place as a point. Zippopotam and Photon answer first, since
 * Nominatim refuses requests from some networks (a data centre IP gets a 403),
 * and Nominatim is the fallback for what they don't know. Null when nothing
 * finds it.
 */
async function geocode(near: Exclude<NearQuery, null>): Promise<DirectoryOrigin | null> {
    const direct = near.kind === 'zip' ? await zippopotam(near.zip) : await zippopotamCity(near.text);
    if (direct.origin) return direct.origin;
    const problems = direct.problem ? [direct.problem] : [];
    if (near.kind === 'place') {
        // Photon and Nominatim answer 403 from the edge network (Dec 8, 2026);
        // they stay last in line for networks where they do work
        const other = await photon(near.text);
        if (other.origin) return other.origin;
        if (other.problem) problems.push(other.problem);
    }

    const params = new URLSearchParams({ format: 'jsonv2', countrycodes: 'us', limit: '1', addressdetails: '1' });
    if (near.kind === 'zip') params.set('postalcode', near.zip);
    else params.set('q', near.text);
    const response = await fetch(`${NOMINATIM}?${params}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
        throw new Error([...problems, `nominatim answered ${response.status}`].join('; '));
    }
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
    const body = new URLSearchParams({ data: overpassQuery(lat, lon, radius) });
    let lastError: Error | null = null;
    for (const { url: endpoint, attempts } of OVERPASS_ENDPOINTS) {
        for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'User-Agent': USER_AGENT,
                    'Content-Type': 'application/x-www-form-urlencoded',
                    Accept: 'application/json',
                },
                body,
                signal: AbortSignal.timeout(OVERPASS_TIMEOUT_MS),
            });
            if (!response.ok) throw new Error(`${new URL(endpoint).host} answered ${response.status}.`);
            // A busy instance explains itself in XML (or HTML) with a 200, so a
            // non-JSON answer means "try the next one", not "these are the shops"
            const text = await response.text();
            if (!text.trimStart().startsWith('{')) {
                throw new Error(`${new URL(endpoint).host} refused the query.`);
            }
            return placesFromOverpass(JSON.parse(text), { lat, lon });
        } catch (err) {
            lastError = err instanceof Error ? err : new Error(String(err));
            // A busy instance usually frees up within a moment
            if (attempt < attempts) await new Promise((wait) => setTimeout(wait, 1200 * attempt));
        }
        }
    }
    throw lastError ?? new Error('No store map answered.');
}

serve('store-directory', async (req) => {
    try {
        return await handle(req);
    } catch (err) {
        // Anything unforeseen still answers with the CORS headers (a bare 500
        // reaches the browser as a CORS error, hiding the cause), and says so.
        console.error('store-directory failed:', err);
        return json(
            {
                error: 'The store list couldn\u2019t be checked. Try again in a moment.',
                detail: err instanceof Error ? err.message : String(err),
            },
            500,
        );
    }
});

async function handle(req: Request): Promise<Response> {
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
    let authUserId: string | undefined;
    try {
        const { data: who } = await caller.auth.getUser();
        authUserId = who.user?.id;
    } catch {
        return json({ error: 'Not signed in' }, 401);
    }
    if (!authUserId) return json({ error: 'Not signed in' }, 401);

    const householdId = typeof body.householdId === 'string' ? body.householdId : '';
    if (!/^[0-9a-f-]{36}$/i.test(householdId)) return json({ error: 'No household' }, 400);
    // Row-level security answers whether this person belongs here at all
    const { data: household } = await caller.from('households').select('id').eq('id', householdId).maybeSingle();
    if (!household) return json({ error: 'Not your household' }, 403);

    const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false },
    });

    const home = await homePlace(admin, householdId);
    const radiusMiles = home?.radiusMiles ?? DEFAULT_RADIUS_MILES;

    // Where to look: what was typed, or the household's own ZIP
    let near: Exclude<NearQuery, null>;
    let from: From;
    let knownPoint: { lat: number; lon: number } | null = null;
    let knownLabel: string | null = null;
    if (body.near !== undefined && body.near !== null && body.near !== '') {
        const typed = parseNear(body.near);
        if (!typed) {
            return json({ error: 'Enter a 5-digit ZIP code or a city and state, like "Hermitage, TN".' }, 400);
        }
        near = typed;
        from = 'typed';
    } else {
        if (!home) return json({ origin: null, reason: 'no_zip', places: [], radius: radiusMiles });
        near = { kind: 'zip', zip: home.zip };
        from = home.from;
        knownPoint = home.point;
        knownLabel = home.label;
    }

    // A household that saved its ZIP before place names were kept (or whose
    // name was never filled in) gets one now: Zippopotam knows the town, and it
    // is saved with the location so every page reads "Springfield, Tennessee"
    // rather than the bare ZIP. Only ever fills an empty name; never overwrites.
    let homeLabel = knownLabel;
    if (knownPoint && !homeLabel && near.kind === 'zip') {
        const looked = await zippopotam(near.zip);
        if (looked.origin?.label) {
            homeLabel = looked.origin.label;
            const { error: labelError } = await admin
                .from('garden_settings')
                .update({ place_label: homeLabel })
                .eq('household_id', householdId)
                .is('place_label', null);
            if (labelError) console.error('store-directory could not save the place name:', labelError.message);
        }
    }

    const key = areaKey(near, radiusMiles);
    const { data: kept } = await admin
        .from('store_directory')
        .select('label, zip, lat, lon, places, fetched_at')
        .eq('area_key', key)
        .maybeSingle();
    const maxAge = DIRECTORY_MAX_AGE_DAYS * 86_400_000;
    if (kept && Date.now() - Date.parse(kept.fetched_at) < maxAge) {
        return json({
            origin: {
                label: from === 'typed' ? (kept.label ?? '') : (homeLabel ?? kept.label ?? ''),
                zip: kept.zip,
                lat: kept.lat,
                lon: kept.lon,
            },
            from,
            places: kept.places,
            radius: radiusMiles,
            fetchedAt: kept.fetched_at,
            cached: true,
        });
    }

    // rate_limits counts people, not sign-ins: people.id is reached through
    // people.user_id, so the auth user id can't be passed (it breaks the key)
    const { data: me } = await admin.from('people').select('id').eq('user_id', authUserId).maybeSingle();
    if (!me) return json({ error: 'Not signed in' }, 401);
    const allowed = await takeRateLimit(admin, me.id, 'store-directory', LOOKS_PER_HOUR, 3600);
    if (!allowed) return json({ error: "You've looked up a lot of places this hour. Try again soon." }, 429);

    let origin: DirectoryOrigin | null;
    try {
        // The household's own point is already saved, so the map service isn't
        // asked about it at all: the home view works even when it can't be reached
        const zipLabel = homeLabel ?? (near.kind === 'zip' ? near.zip : '');
        origin = knownPoint
            ? { label: zipLabel, zip: near.kind === 'zip' ? near.zip : null, ...knownPoint }
            : await geocode(near);
    } catch (err) {
        return json(
            {
                error: "The map service couldn't be reached. Try again in a moment.",
                detail: err instanceof Error ? err.message : String(err),
            },
            502,
        );
    }
    if (!origin) {
        return json({
            origin: null,
            reason: 'not_found',
            places: [],
            radius: radiusMiles,
            error:
                near.kind === 'zip'
                    ? `ZIP ${near.zip} wasn't found. Check it, or try a nearby one.`
                    : `"${near.text}" wasn't found. Try a city and state, like "Hermitage, TN", or a ZIP code.`,
        });
    }

    let places: DirectoryPlace[];
    try {
        places = await overpass(origin.lat, origin.lon, radiusMetres(radiusMiles));
    } catch (err) {
        // A kept answer beats no answer; it says which day it was looked up
        if (kept) {
            return json({
                origin: {
                    label: from === 'typed' ? (kept.label ?? '') : (homeLabel ?? kept.label ?? ''),
                    zip: kept.zip,
                    lat: kept.lat,
                    lon: kept.lon,
                },
                from,
                places: kept.places,
                radius: radiusMiles,
                fetchedAt: kept.fetched_at,
                cached: true,
                stale: true,
            });
        }
        return json(
            {
                error: "The store map is busy right now. Try again in a moment.",
                detail: err instanceof Error ? err.message : String(err),
            },
            502,
        );
    }

    const fetchedAt = new Date().toISOString();
    const { error: keepError } = await admin.from('store_directory').upsert({
        area_key: key,
        label: origin.label,
        zip: origin.zip,
        lat: origin.lat,
        lon: origin.lon,
        places,
        fetched_at: fetchedAt,
    });
    // A cache that can't be written is no reason to fail the answer
    if (keepError) console.error('store-directory could not keep its answer:', keepError.message);

    return json({ origin, from, places, radius: radiusMiles, fetchedAt, cached: false });
}
