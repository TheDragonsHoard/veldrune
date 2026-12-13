/*
  store-directory: the grocery stores near a household (store_picker_phase73,
  Dec 7, 2026; the provider seam and source credits with data_sources_phase87,
  Dec 11, 2026).

  Shopping > Our stores asks this for the shops within the household's radius
  of its ZIP (Manage > Household location), or of a city or ZIP someone types.
  The browser never calls OpenStreetMap itself: the answer is kept in
  store_directory for 30 days per provider, place and radius, so a ZIP is asked
  about once a month however often the picker opens, and the services' usage
  rules (identify the app, go easy) are kept in one place.

    - Nominatim turns a ZIP or a place into a point (skipped when the ZIP is
      the household's, whose point Veldrune already has).
    - The provider in _shared/storeProviders.ts lists the food shops within the
      household's radius of it, with their opening hours when the map has them.
      It asks no instance today: both public Overpass servers refused the app
      and the owner removed them on Dec 11, 2026, so a look answers
      `reason: 'no_source'` instead of calling anyone. An answer kept for the
      place is still the household's own stores, so it goes back marked `stale`
      with the day it was looked up, rather than the household being told it has
      none (Dec 13, 2026). Putting an instance back is a line in that file, not a
      change here or on the page. A radius is what was asked for, and it is never
      widened behind the household's back.

  Every answer carries the credits its sources require (the provider's and the
  geocoder's), computed from the keys recorded with it. That is why a cached
  answer remembers which geocoder produced its point: otherwise the credit would
  disappear from most answers, since an area is kept 30 days.

  Only the ZIP or the typed place leaves Veldrune. The store data is
  OpenStreetMap's (© OpenStreetMap contributors, ODbL) and a ZIP's point is
  Zippopotam's (GeoNames, ODbL); both are named in data_sources.

  POST JSON, signed in:
    { householdId }           within the household's radius of its ZIP
    { householdId, near }     within that radius of a ZIP or "City, ST"
  Answers { origin, from, places, radius, source, credits, fetchedAt, cached }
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
    keptAnswer,
    parseNear,
    radiusMetres,
    type DirectoryOrigin,
    type DirectoryPlace,
    type NearQuery,
} from '../_shared/storeDirectory.ts';
import { creditsFor, isSourceRefusal, noStoreSource, osmProvider, type StoreProvider } from '../_shared/storeProviders.ts';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const ZIP_API = 'https://api.zippopotam.us';
const PHOTON = 'https://photon.komoot.io/api';
const USER_AGENT = 'Veldrune/1.0 (household app; store picker)';
const TIMEOUT_MS = 25_000;
/** Fresh looks (not answered from the cache) per person per hour. */
const LOOKS_PER_HOUR = 15;

/** The store source this function asks. A second one is chosen here and nowhere else. */
const provider: StoreProvider = osmProvider;

type From = 'flyers' | 'garden' | 'typed';

/** Six hours off a source that refused us: long enough to stop asking. */
const BLOCK_HOURS = 6;
const RESTING =
    'The store map has asked Veldrune to stop asking for a while. Add a store by hand, or try again later.';

/**
 * Remembers a refusal so the next look doesn't ask again (store_source_blocks,
 * store_source_blocks_phase87e). A function that keeps asking a source which
 * has banned it is how it stays banned.
 */
async function restSource(admin: SupabaseClient, source: string, reason: string): Promise<void> {
    const { error } = await admin.from('store_source_blocks').upsert({
        source,
        blocked_until: new Date(Date.now() + BLOCK_HOURS * 3_600_000).toISOString(),
        reason: reason.slice(0, 300),
        updated_at: new Date().toISOString(),
    });
    if (error) console.error('store-directory could not rest its source:', error.message);
}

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
        return {
            origin: { label: place.label ?? zip, zip, lat: place.lat, lon: place.lon, source: 'zippopotam' },
            problem: null,
        };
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
        return {
            origin: {
                label: place.label ?? `${city}, ${state}`,
                zip: place.zip,
                lat: place.lat,
                lon: place.lon,
                source: 'zippopotam',
            },
            problem: null,
        };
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
        return {
            origin: { label: place.label ?? text, zip: place.zip, lat: place.lat, lon: place.lon, source: 'photon' },
            problem: null,
        };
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
    return { label: label.slice(0, 160), zip, lat, lon, source: 'nominatim' };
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
    // Kept per provider: a second source must never read or overwrite this one's rows
    const { data: kept } = await admin
        .from('store_directory')
        .select('label, zip, lat, lon, places, fetched_at, origin_source')
        .eq('source', provider.key)
        .eq('area_key', key)
        .maybeSingle();
    const maxAge = DIRECTORY_MAX_AGE_DAYS * 86_400_000;
    if (kept && Date.now() - Date.parse(kept.fetched_at) < maxAge) {
        const geocoder = (kept.origin_source as string | null) ?? null;
        return json({
            origin: {
                label: from === 'typed' ? (kept.label ?? '') : (homeLabel ?? kept.label ?? ''),
                zip: kept.zip,
                lat: kept.lat,
                lon: kept.lon,
                source: geocoder,
            },
            from,
            places: kept.places as DirectoryPlace[],
            radius: radiusMiles,
            source: provider.key,
            credits: creditsFor(provider.key, geocoder),
            fetchedAt: kept.fetched_at,
            cached: true,
        });
    }

    // No instance may be asked (Dec 11, 2026: both public ones refused and the
    // owner removed them). An answer kept for this place is still the
    // household's own stores, so it goes back marked stale with the day it was
    // looked up, rather than the household being told it has none; with nothing
    // kept, the page says plainly that lookups are off.
    if (noStoreSource()) {
        if (kept) {
            return json({
                ...keptAnswer(kept, {
                    from,
                    homeLabel,
                    radiusMiles,
                    source: provider.key,
                    staleReason: 'no_source',
                }),
                credits: creditsFor(provider.key, (kept.origin_source as string | null) ?? null),
            });
        }
        return json({
            origin: null,
            from,
            reason: 'no_source',
            places: [],
            radius: radiusMiles,
            source: null,
            credits: [],
            fetchedAt: null,
            cached: false,
        });
    }

    // A source that refused us is left alone until its block runs out. What was
    // kept is still shown (and says which day it is from) instead of nothing.
    const { data: block } = await admin
        .from('store_source_blocks')
        .select('blocked_until')
        .eq('source', provider.key)
        .maybeSingle();
    if (block && Date.parse(block.blocked_until as string) > Date.now()) {
        if (!kept) return json({ error: RESTING }, 503);
        return json({
            ...keptAnswer(kept, {
                from,
                homeLabel,
                radiusMiles,
                source: provider.key,
                staleReason: 'resting',
            }),
            credits: creditsFor(provider.key, (kept.origin_source as string | null) ?? null),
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
        places = await provider.find(origin.lat, origin.lon, radiusMetres(radiusMiles));
    } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        // A refusal is remembered, so the next look answers from the cache or
        // says so plainly rather than asking a source that has closed the door
        const refused = isSourceRefusal(detail);
        if (refused) await restSource(admin, provider.key, detail);
        // A kept answer beats no answer; it says which day it was looked up
        if (kept) {
            return json({
                ...keptAnswer(kept, {
                    from,
                    homeLabel,
                    radiusMiles,
                    source: provider.key,
                    staleReason: 'failed',
                }),
                credits: creditsFor(provider.key, (kept.origin_source as string | null) ?? null),
            });
        }
        return json({ error: refused ? RESTING : 'The store map is busy right now. Try again in a moment.', detail }, refused ? 503 : 502);
    }

    const fetchedAt = new Date().toISOString();
    const { error: keepError } = await admin.from('store_directory').upsert({
        area_key: key,
        source: provider.key,
        origin_source: origin.source ?? null,
        label: origin.label,
        zip: origin.zip,
        lat: origin.lat,
        lon: origin.lon,
        places,
        fetched_at: fetchedAt,
    });
    // A cache that can't be written is no reason to fail the answer
    if (keepError) console.error('store-directory could not keep its answer:', keepError.message);

    return json({
        origin,
        from,
        places,
        radius: radiusMiles,
        source: provider.key,
        credits: creditsFor(provider.key, origin.source),
        fetchedAt,
        cached: false,
    });
}
