/*
  Reading OpenStreetMap's answers into the stores near a place
  (store_picker_phase73, Dec 7, 2026). Kept free of Deno-only code so Vitest
  checks it, and so the app can share the types (src/features/shopping/stores).

  Overpass returns every food shop around a point as nodes (a pin) or ways (a
  building outline, with its centre). Each becomes one place with its chain
  (OpenStreetMap's brand tag, else the shop's name without a store number), an
  address when the map has one, and its distance from where the search
  started. The same shop mapped twice (a pin inside its building) is kept once.
*/

/** One shop near the search's starting point. */
export interface DirectoryPlace {
    /** OpenStreetMap's own id: "node/123" or "way/456". */
    id: string;
    /** The chain it belongs to ("Kroger", "Food Lion"), or its own name. */
    chain: string;
    /** What this branch is called on the map ("Kroger Marketplace"). */
    name: string;
    address: string | null;
    city: string | null;
    state: string | null;
    postal: string | null;
    lat: number;
    lon: number;
    /** Straight-line distance from the search's starting point. */
    km: number;
    /** The map's opening hours ("Mo-Su 07:00-22:00"), when it lists them. */
    hours: string | null;
    /** Which provider answered (storeProviders.ts), so the app can credit it. */
    source: string;
}

/** Where a search starts. */
export interface DirectoryOrigin {
    label: string;
    zip: string | null;
    lat: number;
    lon: number;
    /**
     * The geocoder that produced the point (zippopotam, nominatim, photon), so
     * its credit can be returned with the answer. Null or absent: not recorded,
     * which a row kept before the column existed will be.
     */
    source?: string | null;
}

/** The kinds of shop a household buys food and household goods at. */
export const SHOP_KINDS = [
    'supermarket',
    'grocery',
    'wholesale',
    'department_store',
    'variety_store',
    'greengrocer',
    'health_food',
    'butcher',
    'convenience',
] as const;

/** Distance in kilometres between two points (haversine). */
export function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
    const rad = Math.PI / 180;
    const dLat = (bLat - aLat) * rad;
    const dLon = (bLon - aLon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The Overpass query: every food shop within the radius that has a name.
 * Convenience stores count only with a brand (a chain like Dollar General
 * mapped as one), so a petrol station's kiosk doesn't crowd out the grocers.
 */
export function overpassQuery(lat: number, lon: number, radiusMetres: number): string {
    const around = `around:${Math.round(radiusMetres)},${lat.toFixed(5)},${lon.toFixed(5)}`;
    const kinds = SHOP_KINDS.filter((k) => k !== 'convenience').join('|');
    return [
        '[out:json][timeout:25];',
        '(',
        `  nwr["shop"~"^(${kinds})$"]["name"](${around});`,
        `  nwr["shop"="convenience"]["brand"](${around});`,
        ');',
        'out center tags 400;',
    ].join('\n');
}

interface OverpassElement {
    type?: string;
    id?: number;
    lat?: number;
    lon?: number;
    center?: { lat?: number; lon?: number };
    tags?: Record<string, string>;
}

function clean(value: string | undefined, max: number): string | null {
    const text = (value ?? '').replace(/\s+/g, ' ').trim();
    return text ? text.slice(0, max) : null;
}

/**
 * A chain's name from a shop's tags: its brand, or its name with any store
 * number taken off ("Publix #1234" is Publix, "Walmart Supercenter" stays as
 * the map wrote it when there's no brand).
 */
export function chainOf(tags: Record<string, string>): string | null {
    const brand = clean(tags.brand, 60);
    if (brand) return brand;
    const name = clean(tags.name, 60);
    if (!name) return null;
    return name.replace(/\s*(#|No\.?\s*|Store\s+)\d+\s*$/i, '').trim() || name;
}

/** The comparison key for a chain: case, punctuation and "the" don't matter. */
export function chainKey(chain: string): string {
    return chain
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[’'.]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/^the /, '')
        .trim();
}

function streetLine(tags: Record<string, string>): string | null {
    const street = [clean(tags['addr:housenumber'], 20), clean(tags['addr:street'], 120)].filter(Boolean).join(' ');
    return street ? street.slice(0, 160) : null;
}

/** Overpass's answer as places, nearest first, each shop once. */
export function placesFromOverpass(answer: unknown, origin: { lat: number; lon: number }): DirectoryPlace[] {
    const elements = (answer as { elements?: OverpassElement[] } | null)?.elements;
    if (!Array.isArray(elements)) return [];

    const places: DirectoryPlace[] = [];
    for (const el of elements) {
        const tags = el.tags ?? {};
        const lat = el.lat ?? el.center?.lat;
        const lon = el.lon ?? el.center?.lon;
        if (typeof lat !== 'number' || typeof lon !== 'number' || !el.type || typeof el.id !== 'number') continue;
        const chain = chainOf(tags);
        const name = clean(tags.name, 120) ?? chain;
        if (!chain || !name) continue;
        const postal = clean(tags['addr:postcode'], 10);
        places.push({
            id: `${el.type}/${el.id}`,
            chain,
            name,
            address: streetLine(tags),
            city: clean(tags['addr:city'], 80),
            state: clean(tags['addr:state'], 40),
            postal: postal && /^\d{5}(-\d{4})?$/.test(postal) ? postal : null,
            lat,
            lon,
            km: Math.round(distanceKm(origin.lat, origin.lon, lat, lon) * 100) / 100,
            hours: clean(tags.opening_hours, 160),
            // This parser reads Overpass, so its places are OpenStreetMap's
            source: 'osm',
        });
    }

    places.sort((a, b) => a.km - b.km || a.name.localeCompare(b.name));

    // A pin inside its own building outline: the same chain within 60 metres is one shop
    const kept: DirectoryPlace[] = [];
    for (const place of places) {
        const twin = kept.find(
            (k) => chainKey(k.chain) === chainKey(place.chain) && distanceKm(k.lat, k.lon, place.lat, place.lon) < 0.06,
        );
        if (!twin) kept.push(place);
        else {
            if (!twin.address && place.address) {
                Object.assign(twin, { address: place.address, city: place.city, state: place.state, postal: place.postal });
            }
            if (!twin.hours && place.hours) twin.hours = place.hours;
        }
    }
    return kept;
}

/** What someone typed to search near: a ZIP, a place, or nothing usable. */
export type NearQuery = { kind: 'zip'; zip: string } | { kind: 'place'; text: string } | null;

export function parseNear(text: unknown): NearQuery {
    if (typeof text !== 'string') return null;
    const trimmed = text.replace(/\s+/g, ' ').trim();
    if (!trimmed) return null;
    const zip = /^(\d{5})(?:-\d{4})?$/.exec(trimmed);
    if (zip) return { kind: 'zip', zip: zip[1] };
    if (trimmed.length < 2 || trimmed.length > 80 || !/[a-z]/i.test(trimmed)) return null;
    return { kind: 'place', text: trimmed };
}

/**
 * The cache key for a search: where it starts and how far it reaches, since a
 * wider radius is a different answer (one_location_phase74).
 */
export function areaKey(near: Exclude<NearQuery, null>, radiusMiles = DEFAULT_RADIUS_MILES): string {
    const where = near.kind === 'zip' ? `zip:${near.zip}` : `place:${near.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
    return `${where}:r${radiusMiles}`;
}

/** How long a place's answer is kept before OpenStreetMap is asked again. */
export const DIRECTORY_MAX_AGE_DAYS = 30;

/** The household's search radius: how far from its ZIP's centre to look. */
export const DEFAULT_RADIUS_MILES = 25;
export const MIN_RADIUS_MILES = 1;
export const MAX_RADIUS_MILES = 100;

/** A radius in the metres Overpass works in, kept inside the allowed range. */
export function radiusMetres(miles: number | null | undefined): number {
    const value = Number.isFinite(miles) ? Math.round(miles as number) : DEFAULT_RADIUS_MILES;
    const clamped = Math.min(MAX_RADIUS_MILES, Math.max(MIN_RADIUS_MILES, value));
    return Math.round(clamped * 1609.344);
}

/** The columns store_directory keeps that an answer served again needs. */
export interface KeptDirectoryRow {
    label: string | null;
    zip: string | null;
    lat: number;
    lon: number;
    places: DirectoryPlace[];
    fetched_at: string;
    origin_source: string | null;
}

/** Why a kept answer is served instead of a fresh look. */
export type StaleReason =
    /** No map instance may be asked at all (the endpoint list is empty). */
    | 'no_source'
    /** The source refused the app and is resting for a while. */
    | 'resting'
    /** The look failed: the map was busy or unreachable. */
    | 'failed';

/**
 * A kept answer sent again, marked stale with the day it was looked up, so no
 * page can pass it off as today's. Three things bring one back: a map source
 * resting after a refusal, a look that failed, and no source in use at all —
 * which is the case now, so a household that looked its place up before keeps
 * its own stores instead of being told it has none.
 */
export function keptAnswer(
    kept: KeptDirectoryRow,
    context: {
        from: 'flyers' | 'garden' | 'typed';
        /** The household's saved place name, which outranks the kept one. */
        homeLabel: string | null;
        radiusMiles: number;
        /** Which provider kept it (store_directory.source). */
        source: string;
        staleReason: StaleReason;
    },
) {
    const geocoder = kept.origin_source ?? null;
    return {
        origin: {
            label: context.from === 'typed' ? (kept.label ?? '') : (context.homeLabel ?? kept.label ?? ''),
            zip: kept.zip,
            lat: kept.lat,
            lon: kept.lon,
            source: geocoder,
        },
        from: context.from,
        places: kept.places,
        radius: context.radiusMiles,
        source: context.source,
        fetchedAt: kept.fetched_at,
        cached: true,
        stale: true,
        staleReason: context.staleReason,
    };
}
