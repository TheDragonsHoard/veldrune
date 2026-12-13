import { describe, expect, it } from 'vitest';
import {
    areaKey,
    chainKey,
    chainOf,
    distanceKm,
    keptAnswer,
    overpassQuery,
    parseNear,
    placesFromOverpass,
    radiusMetres,
} from './storeDirectory';

/** Downtown Nashville, the starting point for these answers. */
const ORIGIN = { lat: 36.1627, lon: -86.7816 };

/** The shape of an Overpass answer, trimmed to what is read. */
const ANSWER = {
    elements: [
        {
            type: 'way',
            id: 200,
            center: { lat: 36.1505, lon: -86.7983 },
            tags: {
                shop: 'supermarket',
                brand: 'Kroger',
                name: 'Kroger',
                'addr:housenumber': '2201',
                'addr:street': '21st Avenue South',
                'addr:city': 'Nashville',
                'addr:state': 'TN',
                'addr:postcode': '37212',
                opening_hours: 'Mo-Su 07:00-22:00',
            },
        },
        // The same Kroger as a pin inside the building, without an address
        { type: 'node', id: 201, lat: 36.1506, lon: -86.7982, tags: { shop: 'supermarket', brand: 'Kroger', name: 'Kroger' } },
        { type: 'node', id: 300, lat: 36.17, lon: -86.78, tags: { shop: 'supermarket', name: 'Publix #1234' } },
        { type: 'node', id: 400, lat: 36.3, lon: -86.6, tags: { shop: 'supermarket', brand: 'Kroger', name: 'Kroger Marketplace', 'addr:postcode': 'TN 37' } },
        // Nothing to call it: skipped
        { type: 'node', id: 500, lat: 36.16, lon: -86.78, tags: { shop: 'supermarket' } },
        // No position: skipped
        { type: 'way', id: 600, tags: { shop: 'supermarket', name: 'Aldi' } },
    ],
};

describe('distanceKm', () => {
    it('is zero for the same point and about right for a known pair', () => {
        expect(distanceKm(36, -86, 36, -86)).toBe(0);
        // Nashville to Memphis is about 315 km in a straight line
        expect(distanceKm(36.1627, -86.7816, 35.1495, -90.049)).toBeGreaterThan(300);
        expect(distanceKm(36.1627, -86.7816, 35.1495, -90.049)).toBeLessThan(330);
    });
});

describe('chainOf and chainKey', () => {
    it('prefers the brand, and takes a store number off a name', () => {
        expect(chainOf({ brand: 'Food Lion', name: 'Food Lion Hermitage' })).toBe('Food Lion');
        expect(chainOf({ name: 'Publix #1234' })).toBe('Publix');
        expect(chainOf({ name: 'H.G. Hill Food Stores' })).toBe('H.G. Hill Food Stores');
        expect(chainOf({})).toBeNull();
    });

    it('compares chains without case, punctuation or "the"', () => {
        expect(chainKey("Trader Joe's")).toBe(chainKey('trader joes'));
        expect(chainKey('The Fresh Market')).toBe(chainKey('Fresh Market'));
        expect(chainKey('H.G. Hill')).toBe(chainKey('HG Hill'));
        expect(chainKey('Kroger')).not.toBe(chainKey('Food Lion'));
    });
});

describe('placesFromOverpass', () => {
    const places = placesFromOverpass(ANSWER, ORIGIN);

    it('keeps each shop once, nearest first', () => {
        // The Kroger pin is a few metres nearer than its building's centre, so the pin is kept
        expect(places.map((p) => p.id)).toEqual(['node/300', 'node/201', 'node/400']);
        expect(places[0].km).toBeLessThan(places[1].km);
    });

    it("reads the chain, the name and the address, taking the building's address for its pin", () => {
        const kroger = places.find((p) => p.id === 'node/201')!;
        expect(kroger.chain).toBe('Kroger');
        expect(kroger.address).toBe('2201 21st Avenue South');
        expect(kroger.city).toBe('Nashville');
        expect(kroger.postal).toBe('37212');
        expect(kroger.hours).toBe('Mo-Su 07:00-22:00');
        expect(places.find((p) => p.id === 'node/300')!.chain).toBe('Publix');
        expect(places.find((p) => p.id === 'node/300')!.name).toBe('Publix #1234');
        expect(places.find((p) => p.id === 'node/300')!.hours).toBeNull();
    });

    it('drops a postcode that is not a ZIP', () => {
        expect(places.find((p) => p.id === 'node/400')!.postal).toBeNull();
    });

    it('says which provider every place came from, so the app can credit it', () => {
        expect(places.every((p) => p.source === 'osm')).toBe(true);
    });

    it('answers nothing for an answer without elements', () => {
        expect(placesFromOverpass(null, ORIGIN)).toEqual([]);
        expect(placesFromOverpass({ remark: 'timeout' }, ORIGIN)).toEqual([]);
    });
});

describe('parseNear and areaKey', () => {
    it('reads a ZIP, ZIP+4 or a place', () => {
        expect(parseNear('37076')).toEqual({ kind: 'zip', zip: '37076' });
        expect(parseNear(' 37076-1234 ')).toEqual({ kind: 'zip', zip: '37076' });
        expect(parseNear('Hermitage, TN')).toEqual({ kind: 'place', text: 'Hermitage, TN' });
    });

    it('refuses what cannot be a place', () => {
        expect(parseNear('')).toBeNull();
        expect(parseNear('1234')).toBeNull();
        expect(parseNear(42)).toBeNull();
        expect(parseNear('x'.repeat(81))).toBeNull();
    });

    it('keys the cache the same however the place was typed', () => {
        expect(areaKey({ kind: 'zip', zip: '37076' }, 25)).toBe('zip:37076:r25');
        expect(areaKey({ kind: 'place', text: 'Hermitage,  TN' }, 10)).toBe(
            areaKey({ kind: 'place', text: 'hermitage tn' }, 10),
        );
    });

    it('keeps a different radius as a different answer', () => {
        expect(areaKey({ kind: 'zip', zip: '37076' }, 10)).not.toBe(areaKey({ kind: 'zip', zip: '37076' }, 50));
    });
});

describe('radiusMetres', () => {
    it('turns the household radius into metres', () => {
        expect(radiusMetres(25)).toBe(40_234);
        expect(radiusMetres(1)).toBe(1609);
    });

    it('keeps nonsense inside the allowed range, at the 25-mile default', () => {
        expect(radiusMetres(null)).toBe(40_234);
        expect(radiusMetres(0)).toBe(1609);
        expect(radiusMetres(500)).toBe(160_934);
    });
});

describe('overpassQuery', () => {
    it('asks for named food shops around the point, and branded convenience stores', () => {
        const q = overpassQuery(36.1627, -86.7816, 16093);
        expect(q).toContain('around:16093,36.16270,-86.78160');
        expect(q).toContain('supermarket|grocery');
        expect(q).toContain('["shop"="convenience"]["brand"]');
        expect(q).toContain('[out:json]');
    });
});

describe('keptAnswer', () => {
    const kept = {
        label: '37203, Nashville, Tennessee',
        zip: '37203',
        lat: 36.15,
        lon: -86.79,
        places: [
            {
                id: 'node/1',
                chain: 'Kroger',
                name: 'Kroger',
                address: null,
                city: 'Nashville',
                state: 'TN',
                postal: '37203',
                lat: 36.16,
                lon: -86.78,
                km: 1.2,
                hours: null,
                source: 'osm',
            },
        ],
        fetched_at: '2026-11-02T12:00:00.000Z',
        origin_source: 'zippopotam',
    };
    const context = {
        from: 'garden' as const,
        homeLabel: 'Nashville, TN (home)',
        radiusMiles: 25,
        source: 'osm',
        staleReason: 'no_source' as const,
    };

    it('marks a kept answer stale, with the day it was looked up, and keeps its stores', () => {
        const answer = keptAnswer(kept, context);
        expect(answer.stale).toBe(true);
        expect(answer.cached).toBe(true);
        expect(answer.staleReason).toBe('no_source');
        expect(answer.fetchedAt).toBe('2026-11-02T12:00:00.000Z');
        expect(answer.places).toHaveLength(1);
        expect(answer.places[0].chain).toBe('Kroger');
        expect(answer.radius).toBe(25);
        expect(answer.source).toBe('osm');
    });

    it("names the household's place for a home search, and what was typed for a typed one", () => {
        expect(keptAnswer(kept, context).origin.label).toBe('Nashville, TN (home)');
        // The kept name stands in when the household's has never been filled in
        expect(keptAnswer({ ...kept, label: null }, { ...context, homeLabel: null }).origin.label).toBe('');
        expect(keptAnswer({ ...kept, label: null }, context).origin.label).toBe('Nashville, TN (home)');
        expect(keptAnswer(kept, { ...context, from: 'typed' }).origin.label).toBe('37203, Nashville, Tennessee');
        expect(keptAnswer(kept, { ...context, from: 'typed' }).from).toBe('typed');
    });

    it('keeps the geocoder that produced the point, so its credit can still be shown', () => {
        expect(keptAnswer(kept, context).origin.source).toBe('zippopotam');
        expect(keptAnswer({ ...kept, origin_source: null }, context).origin.source).toBeNull();
    });

    it('says why it is served, so the page words its note for the real reason', () => {
        for (const staleReason of ['no_source', 'resting', 'failed'] as const) {
            expect(keptAnswer(kept, { ...context, staleReason }).staleReason).toBe(staleReason);
        }
    });
});
