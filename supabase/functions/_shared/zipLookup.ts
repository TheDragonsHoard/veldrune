/*
  Reading a ZIP's place from the map service (one_location_phase74, Dec 7,
  2026). Pure TypeScript with no imports, so Vitest checks it
  (zipLookup.test.ts) and the location-lookup Edge Function stays thin.

  A ZIP is five digits. The place comes from OpenStreetMap's Nominatim (free,
  no key) and the USDA zone from phzmapi.org (the same source the garden's
  location form uses). Nothing here talks to the network.
*/

/** How long a ZIP's answer is kept before the map service is asked again. */
export const ZIP_CACHE_DAYS = 365;

/** Fresh looks per person per hour: the form saves once, not in a loop. */
export const ZIP_LOOKUPS_PER_HOUR = 20;

/**
 * The ZIP as stored, or null. Five digits; a ZIP+4 is accepted and shortened,
 * since people paste what their mail says.
 */
export function normalizeZip(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const m = /^(\d{5})(?:-\d{4})?$/.exec(value.replace(/\s+/g, ''));
    return m ? m[1] : null;
}

/** Where a ZIP is, and what the map service calls it. */
export interface ZipPlace {
    lat: number;
    lon: number;
    label: string | null;
}


interface NominatimAnswer {
    lat?: string;
    lon?: string;
    display_name?: string;
    address?: { postcode?: string; city?: string; town?: string; village?: string; state?: string };
}

/**
 * Nominatim's answer as the place, or null when it found nothing usable. The
 * label reads "37203, Nashville, Tennessee" from the address parts, falling
 * back to the service's own long name.
 */
export function readNominatim(answer: unknown): ZipPlace | null {
    const first = (Array.isArray(answer) ? answer[0] : null) as NominatimAnswer | null;
    if (!first) return null;
    const lat = Number(first.lat);
    const lon = Number(first.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;

    const town = first.address?.city ?? first.address?.town ?? first.address?.village ?? null;
    const parts = [first.address?.postcode ?? null, town, first.address?.state ?? null].filter(Boolean);
    const label = (parts.length >= 2 ? parts.join(', ') : first.display_name ?? null)?.slice(0, 160) ?? null;
    return { lat, lon, label };
}

/**
 * Zippopotam.us's answer for a ZIP (free, no key, US only): its point and
 * "37172, Springfield, TN". Null when it doesn't know the ZIP or the answer
 * is unusable.
 */
export function readZippopotam(answer: unknown, zip: string): ZipPlace | null {
    const first = (answer as { places?: { latitude?: string; longitude?: string; 'place name'?: string; state?: string }[] } | null)
        ?.places?.[0];
    if (!first) return null;
    const lat = Number(first.latitude);
    const lon = Number(first.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;

    const parts = [zip, first['place name'] ?? null, first.state ?? null].filter(Boolean);
    return { lat, lon, label: parts.join(', ').slice(0, 160) };
}

/**
 * Zippopotam.us's answer for a city in a state ("Hermitage", "TN"): every ZIP
 * the town spans, averaged to one point, and the first ZIP. Null when it knows
 * no such place.
 */
export function readZippopotamCity(answer: unknown, city: string, state: string): PlacePoint | null {
    const places = (answer as { places?: { latitude?: string; longitude?: string; 'post code'?: string }[] } | null)
        ?.places;
    if (!Array.isArray(places) || places.length === 0) return null;

    const points: { lat: number; lon: number }[] = [];
    for (const place of places) {
        const lat = Number(place.latitude);
        const lon = Number(place.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
        points.push({ lat, lon });
    }
    if (points.length === 0) return null;

    const lat = points.reduce((sum, p) => sum + p.lat, 0) / points.length;
    const lon = points.reduce((sum, p) => sum + p.lon, 0) / points.length;
    const zip = /^\d{5}/.exec(places[0]['post code'] ?? '')?.[0] ?? null;
    return { lat, lon, zip, label: `${city}, ${state}`.slice(0, 160) };
}

/** A typed place's point, with its ZIP when the service knows one. */
export interface PlacePoint extends ZipPlace {
    zip: string | null;
}

/**
 * Photon's answer (komoot's OpenStreetMap search, free, no key) as a point and
 * "Springfield, TN". Null when it found nothing usable. (Kept as a last
 * resort: from Supabase's network it answers 403, as Nominatim does.)
 */
export function readPhoton(answer: unknown): PlacePoint | null {
    const feature = (answer as { features?: { geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> }[] } | null)
        ?.features?.[0];
    const coordinates = feature?.geometry?.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
    const lon = Number(coordinates[0]);
    const lat = Number(coordinates[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;

    const p = feature?.properties ?? {};
    const town = (p.city ?? p.town ?? p.village ?? p.name ?? null) as string | null;
    const state = (p.state ?? null) as string | null;
    const postcode = typeof p.postcode === 'string' ? p.postcode : '';
    const zip = /^\d{5}/.exec(postcode)?.[0] ?? null;
    const label = [town, state].filter(Boolean).join(', ').slice(0, 160);
    return { lat, lon, label: label || null, zip };
}

/** The USDA zone phzmapi.org answers ("7a"), lowercased, or null. */
export function readZone(answer: unknown): string | null {
    const zone = (answer as { zone?: unknown } | null)?.zone;
    if (typeof zone !== 'string') return null;
    const trimmed = zone.trim().toLowerCase();
    return /^\d{1,2}[ab]?$/.test(trimmed) ? trimmed : null;
}
