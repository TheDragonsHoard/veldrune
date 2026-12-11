import { describe, expect, it } from 'vitest';
import {
    creditsFor,
    GEOCODER_CREDITS,
    isSourceRefusal,
    noStoreSource,
    osmProvider,
    shopsFromOverpassAnswer,
    storeProvider,
    STORE_PROVIDERS,
} from './storeProviders';

describe('the provider registry', () => {
    it('names OpenStreetMap, keys it as the database does, and requires its credit', () => {
        expect(osmProvider.key).toBe('osm');
        expect(osmProvider.label).toBe('OpenStreetMap');
        expect(osmProvider.attribution.text).toBe('© OpenStreetMap contributors');
        expect(osmProvider.attribution.url).toContain('openstreetmap.org/copyright');
    });

    it('looks a provider up by key, and refuses one it does not have', () => {
        expect(storeProvider('osm')).toBe(osmProvider);
        expect(storeProvider('google_places')).toBeNull();
        expect(storeProvider(null)).toBeNull();
        expect(storeProvider('')).toBeNull();
        // Not inherited from Object.prototype
        expect(storeProvider('toString')).toBeNull();
        expect(Object.keys(STORE_PROVIDERS)).toEqual(['osm']);
    });

    it('gives every provider a find(), so a second one needs no change elsewhere', () => {
        for (const provider of Object.values(STORE_PROVIDERS)) {
            expect(typeof provider.find).toBe('function');
            expect(provider.attribution.url.startsWith('https://')).toBe(true);
            for (const link of provider.alsoShow ?? []) expect(link.url.startsWith('https://')).toBe(true);
        }
    });

    it("carries the map's report-an-error link, which the copyright guidelines ask for", () => {
        const report = osmProvider.alsoShow?.find((link) => /report/i.test(link.text));
        expect(report?.url).toBe('https://www.openstreetmap.org/fixthemap');
    });
});

describe('the store source in use', () => {
    // Both public instances refused the app and were removed on Dec 11, 2026.
    // A look must fail at once rather than reach a server that said no.
    it('asks nobody while no instance is allowed', async () => {
        expect(noStoreSource()).toBe(true);
        await expect(osmProvider.find(36.16, -86.78, 40_000)).rejects.toThrow(/No store map source/);
    });
});

describe('shopsFromOverpassAnswer', () => {
    const origin = { lat: 36.16, lon: -86.78 };

    it('reads a real answer, and an area with no shops is a real answer', () => {
        expect(shopsFromOverpassAnswer('{"elements":[]}', origin)).toEqual([]);
        const one = shopsFromOverpassAnswer(
            JSON.stringify({
                elements: [
                    { type: 'node', id: 12345, lat: 36.17, lon: -86.79, tags: { shop: 'supermarket', name: 'Publix' } },
                ],
            }),
            origin,
        );
        expect(one).toHaveLength(1);
        expect(one[0].name).toBe('Publix');
    });

    // The bug this guards: an empty answer is cached for 30 days, so a busy
    // Overpass would blank the store list for a month unless it counts as a failure
    it('refuses an error dressed as a 200, so it is never kept as "no shops"', () => {
        expect(() => shopsFromOverpassAnswer('{"remark":"runtime error: Query timed out"}', origin)).toThrow(
            /error instead of shops/,
        );
        expect(() => shopsFromOverpassAnswer('{}', origin)).toThrow(/error instead of shops/);
        expect(() => shopsFromOverpassAnswer('{"elements":"none"}', origin)).toThrow(/error instead of shops/);
    });

    it('refuses what is not JSON at all', () => {
        expect(() => shopsFromOverpassAnswer('<html>busy</html>', origin)).toThrow(/refused the query/);
    });
});

describe('isSourceRefusal', () => {
    it('knows a closed door from a bad day', () => {
        expect(isSourceRefusal('overpass.openstreetmap.fr answered 403')).toBe(true);
        expect(isSourceRefusal('Your queries are permanently banned from overpass-api.de')).toBe(true);
        expect(isSourceRefusal('This service is only available to white-listed usages')).toBe(true);
    });

    it('does not rest a source that was merely busy', () => {
        expect(isSourceRefusal('overpass.openstreetmap.fr answered 504')).toBe(false);
        expect(isSourceRefusal('overpass.openstreetmap.fr refused the query')).toBe(false);
        expect(isSourceRefusal('The operation timed out')).toBe(false);
    });
});

describe('creditsFor', () => {
    it('carries the store credit, the geocoder credit and the terms link', () => {
        const credits = creditsFor('osm', 'zippopotam');
        expect(credits.map((c) => c.text)).toEqual([
            '© OpenStreetMap contributors',
            '© Zippopotam.us Project, from GeoNames (ODbL)',
            'Report a map error',
        ]);
        // The offer to report an error reads last, after every credit
        expect(credits[credits.length - 1].url).toContain('fixthemap');
    });

    it('shows the same credit once when both sources are OpenStreetMap', () => {
        // Nominatim's data is the same map data, so it needs no second line
        const credits = creditsFor('osm', 'nominatim').map((c) => c.text);
        expect(credits).toEqual(['© OpenStreetMap contributors', 'Report a map error']);
        expect(creditsFor('osm', 'photon')).toHaveLength(2);
    });

    it('credits the store source alone when the point came from the household row', () => {
        // The household's saved point was never geocoded for this answer
        expect(creditsFor('osm', null).map((c) => c.text)).toEqual([
            '© OpenStreetMap contributors',
            'Report a map error',
        ]);
        expect(creditsFor('osm', undefined)).toHaveLength(2);
    });

    it('never invents a credit for a source it does not know', () => {
        expect(creditsFor('google_places', null)).toEqual([]);
        expect(creditsFor('osm', 'some_new_geocoder')).toHaveLength(2);
    });

    it('keeps a credit for every geocoder the code can name', () => {
        for (const key of ['zippopotam', 'nominatim', 'photon']) {
            expect(GEOCODER_CREDITS[key].url.startsWith('https://')).toBe(true);
            expect(GEOCODER_CREDITS[key].text.length).toBeGreaterThan(0);
        }
    });
});
