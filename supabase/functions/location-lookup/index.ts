/*
  location-lookup: a ZIP code as coordinates and a growing zone
  (one_location_phase74, Dec 7, 2026).

  The Manage tab saves the household's ZIP and search radius. The browser must
  not be the one turning a ZIP into a point, so this function does it:

    - Nominatim (OpenStreetMap, free, no key) gives the point and a readable
      label, "37203, Nashville, Tennessee".
    - phzmapi.org gives the USDA zone, the same source the garden's location
      form uses. A ZIP the zone map doesn't know still saves its point; the
      zone is just left as it was.

  Each ZIP's answer is kept in zip_lookups for a year, so the map service is
  asked once per ZIP however many households use it. That table has no
  policies: only this function (the service role) reads or writes it.

  POST JSON, signed in: { householdId, zip }
  Answers { zip, lat, lon, label, zone, cached } or { error }.
*/
import { serve } from '../_shared/serve.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';
import {
    normalizeZip,
    readNominatim,
    readZone,
    readZippopotam,
    ZIP_CACHE_DAYS,
    ZIP_LOOKUPS_PER_HOUR,
} from '../_shared/zipLookup.ts';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const ZIP_API = 'https://api.zippopotam.us';
const ZONE_MAP = 'https://phzmapi.org';
const USER_AGENT = 'Veldrune/1.0 (household app; location)';
const TIMEOUT_MS = 15_000;

interface ZipAnswer {
    zip: string;
    lat: number;
    lon: number;
    label: string | null;
    zone: string | null;
}

async function geocode(zip: string): Promise<{ lat: number; lon: number; label: string | null } | null> {
    // Zippopotam answers first: the map service refuses some networks (a data
    // centre IP gets a 403), and a ZIP is all this needs
    try {
        const quick = await fetch(`${ZIP_API}/us/${zip}`, {
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (quick.ok) {
            const place = readZippopotam(await quick.json(), zip);
            if (place) return place;
        }
    } catch {
        // Fall through to the map service
    }

    const params = new URLSearchParams({
        format: 'jsonv2',
        countrycodes: 'us',
        limit: '1',
        postalcode: zip,
        addressdetails: '1',
    });
    const response = await fetch(`${NOMINATIM}?${params}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`The map service answered ${response.status}.`);
    return readNominatim(await response.json());
}

/** The USDA zone, or null when the zone map has no answer for the ZIP. */
async function zoneOf(zip: string): Promise<string | null> {
    try {
        const response = await fetch(`${ZONE_MAP}/${zip}.json`, {
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) return null;
        return readZone(await response.json());
    } catch {
        return null;
    }
}

serve('location-lookup', async (req) => {
    try {
        return await handle(req);
    } catch (err) {
        // Still answer with CORS, or the browser shows only a CORS error
        console.error('location-lookup failed:', err);
        return json(
            {
                error: 'The ZIP couldn\u2019t be looked up. Try again in a moment.',
                detail: err instanceof Error ? err.message : String(err),
            },
            500,
        );
    }
});

async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

    let body: { householdId?: unknown; zip?: unknown };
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

    const zip = normalizeZip(body.zip);
    if (!zip) return json({ error: 'Enter a 5-digit ZIP code, like 37203.' }, 400);

    const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false },
    });

    const { data: kept } = await admin
        .from('zip_lookups')
        .select('zip, label, lat, lon, zone, fetched_at')
        .eq('zip', zip)
        .maybeSingle();
    const maxAge = ZIP_CACHE_DAYS * 86_400_000;
    if (kept && Date.now() - Date.parse(kept.fetched_at) < maxAge) {
        const answer: ZipAnswer = { zip: kept.zip, lat: kept.lat, lon: kept.lon, label: kept.label, zone: kept.zone };
        return json({ ...answer, cached: true });
    }

    // rate_limits counts people, not sign-ins: people.id is reached through
    // people.user_id, so the auth user id can't be passed (it breaks the key)
    const { data: me } = await admin.from('people').select('id').eq('user_id', authUserId).maybeSingle();
    if (!me) return json({ error: 'Not signed in' }, 401);
    const allowed = await takeRateLimit(admin, me.id, 'location-lookup', ZIP_LOOKUPS_PER_HOUR, 3600);
    if (!allowed) return json({ error: "You've looked up a lot of ZIP codes this hour. Try again soon." }, 429);

    let place: { lat: number; lon: number; label: string | null } | null;
    try {
        place = await geocode(zip);
    } catch (err) {
        return json(
            {
                error: "The map service couldn't be reached. Try again in a moment.",
                detail: err instanceof Error ? err.message : String(err),
            },
            502,
        );
    }
    if (!place) {
        return json({ error: `ZIP ${zip} wasn't found. Check it, or try a nearby one.` }, 422);
    }

    const zone = await zoneOf(zip);
    const { error: keepError } = await admin.from('zip_lookups').upsert({
        zip,
        label: place.label,
        lat: place.lat,
        lon: place.lon,
        zone,
        fetched_at: new Date().toISOString(),
    });
    // A cache that can't be written is no reason to fail the answer
    if (keepError) console.error('location-lookup could not keep its answer:', keepError.message);

    const answer: ZipAnswer = { zip, lat: place.lat, lon: place.lon, label: place.label, zone };
    return json({ ...answer, cached: false });
}
