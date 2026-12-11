/*
  The store locator's providers (data_sources_phase87, Part 2, Dec 11, 2026).

  One provider is in use — OpenStreetMap through Overpass — and the point of
  this file is that it stays the only thing the store-directory function knows
  about a provider. A second source is a new object in STORE_PROVIDERS with its
  own find(), its own key (matching data_sources.key and
  store_directory.source) and its own required credit; the function, the
  response and the page are unchanged. Adding Google Places, for instance,
  needs no edit outside this file and its registry row.

  Credits live here because they are a condition of using the data, not a
  display detail: the function returns them with every answer, cached ones
  included, so a page can never show a source's data without its credit.

  Transport only. Reading Overpass's answer stays in storeDirectory.ts
  (placesFromOverpass), where its tests are, and nothing here imports Deno-only
  code, so Vitest loads it.
*/
import { overpassQuery, placesFromOverpass, type DirectoryPlace } from './storeDirectory.ts';

/** What must be printed wherever a source's data is shown. */
export interface Attribution {
    text: string;
    /** An https link; the page renders the text as the link. */
    url: string;
}

export interface StoreProvider {
    /** Matches data_sources.key and store_directory.source. Never renamed. */
    key: string;
    label: string;
    attribution: Attribution;
    /**
     * Links a source's terms require beside the credit — OpenStreetMap's own
     * copyright guidelines ask for a way to report map errors — shown wherever
     * the data appears, cached answers included.
     */
    alsoShow?: Attribution[];
    /** The places within `radiusMetres` of a point, nearest first. */
    find(lat: number, lon: number, radiusMetres: number): Promise<DirectoryPlace[]>;
}

/*
  The instances the app may ask: none, on purpose. FOSSGIS runs
  overpass-api.de and banned the app permanently on Dec 11, 2026; OpenStreetMap
  France runs the other public instance, which answers "This service is only
  available to white-listed usages" and lists the usages it allows, Veldrune's
  not among them. The owner removed both that day, so the list is empty and a
  store look says so at once instead of spending a request on a server that has
  already refused.

  Kumi, private.coffee and osm.jp were measured on Dec 11, 2026 and either
  serve an error page or do not answer at all, so they were never candidates.

  Putting an instance back is one line here, once its operator has said yes;
  docs/overpass-whitelist-request.md keeps the record. It is tried once: retrying
  a refusal is what earned the first ban, and the function rests a source that
  refuses it (store_source_blocks, store_source_blocks_phase87e) rather than
  calling again.
*/
const OVERPASS_ENDPOINTS: string[] = [];

/** True while no map instance may be asked, so a look answers plainly instead. */
export function noStoreSource(): boolean {
    return OVERPASS_ENDPOINTS.length === 0;
}
/** A 25-mile query normally answers in a few seconds; a refusal answers at once. */
const OVERPASS_TIMEOUT_MS = 12_000;

/*
  What a refusal looks like: a 403, a ban notice, a whitelist notice. Anything
  else (a busy instance's 502, a timeout) is a bad day, not a closed door, and
  is worth asking the next instance about.
*/
const REFUSAL = /banned|white-?list|403/i;
export function isSourceRefusal(message: string): boolean {
    return REFUSAL.test(message);
}
const USER_AGENT = 'Veldrune/1.0 (household app; store picker)';

/*
  Overpass reports its own failures with a 200 and a JSON body: a query that
  times out or is malformed comes back as `{"remark": "runtime error: ..."}`
  with no `elements` at all. Parsing that as "no shops here" would write an
  empty answer into the 30-day cache and hide every store from that area for a
  month, so an answer without an `elements` array counts as a refusal and the
  next endpoint is tried. A real answer always carries the array, empty or not.
*/
export function shopsFromOverpassAnswer(text: string, origin: { lat: number; lon: number }): DirectoryPlace[] {
    if (!text.trimStart().startsWith('{')) throw new Error('refused the query');
    const answer: unknown = JSON.parse(text);
    if (!Array.isArray((answer as { elements?: unknown } | null)?.elements)) {
        throw new Error('answered an error instead of shops');
    }
    return placesFromOverpass(answer, origin);
}

/** Every food shop within the radius, from Overpass. */
async function overpass(lat: number, lon: number, radius: number): Promise<DirectoryPlace[]> {
    if (noStoreSource()) throw new Error('No store map source is in use.');
    const body = new URLSearchParams({ data: overpassQuery(lat, lon, radius) });
    const failures: string[] = [];
    for (const endpoint of OVERPASS_ENDPOINTS) {
        const host = new URL(endpoint).host;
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
            if (!response.ok) throw new Error(`${host} answered ${response.status}`);
            // A busy instance explains itself in XML (or HTML) with a 200, and a
            // failed query comes back as JSON with only a `remark`, so anything
            // but a real answer means "try the next one", not "no shops here"
            return shopsFromOverpassAnswer(await response.text(), { lat, lon });
        } catch (err) {
            failures.push(`${host}: ${err instanceof Error ? err.message : String(err)}`);
        }
    }
    // Every instance's reason, so a refusal reads as one instead of as a timeout
    throw new Error(failures.join('; ') || 'No store map answered.');
}

export const osmProvider: StoreProvider = {
    key: 'osm',
    label: 'OpenStreetMap',
    attribution: { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' },
    // OpenStreetMap's copyright guidelines ask for this beside the credit, so
    // users can report errors (openstreetmap.org/copyright)
    alsoShow: [{ text: 'Report a map error', url: 'https://www.openstreetmap.org/fixthemap' }],
    find: overpass,
};

/** Every provider the app can name. One today; a second is one more line. */
export const STORE_PROVIDERS: Record<string, StoreProvider> = {
    osm: osmProvider,
};

/**
 * A provider by key, or null when the key isn't one Veldrune uses. Own
 * properties only: `key in` would find "toString" on the prototype chain and
 * hand back a function as if it were a provider.
 */
export function storeProvider(key: string | null | undefined): StoreProvider | null {
    if (!key) return null;
    return Object.prototype.hasOwnProperty.call(STORE_PROVIDERS, key) ? STORE_PROVIDERS[key] : null;
}

/**
 * The credit each geocoder requires, keyed as DirectoryOrigin.source names it.
 * Zippopotam's data is GeoNames under the ODbL; the other two are OpenStreetMap
 * answers and need the same credit as the map data itself.
 */
export const GEOCODER_CREDITS: Record<string, Attribution> = {
    zippopotam: { text: '© Zippopotam.us Project, from GeoNames (ODbL)', url: 'https://zippopotam.us/' },
    nominatim: { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' },
    photon: { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' },
};

/**
 * Everything one store answer must show: its provider's credit and the links
 * its terms require, then its geocoder's credit, each once. Zippopotam plus
 * OpenStreetMap credits both; a Nominatim lookup is the same credit as the map
 * data, so it appears a single time. The report-a-map-error link stays last, so
 * it reads as an offer beside the credits rather than as another source.
 */
export function creditsFor(providerKey: string, geocodeKey: string | null | undefined): Attribution[] {
    const credits: Attribution[] = [];
    const add = (credit: Attribution | undefined) => {
        if (credit && !credits.some((seen) => seen.text === credit.text)) credits.push(credit);
    };
    const provider = storeProvider(providerKey);
    add(provider?.attribution);
    add(geocodeKey ? GEOCODER_CREDITS[geocodeKey] : undefined);
    for (const extra of provider?.alsoShow ?? []) add(extra);
    return credits;
}
