import { describe, expect, it } from 'vitest';
import { normalizeZip, readNominatim, readPhoton, readZippopotam, readZippopotamCity, readZone } from './zipLookup';

describe('normalizeZip', () => {
    it('takes five digits, and shortens a ZIP+4', () => {
        expect(normalizeZip('37203')).toBe('37203');
        expect(normalizeZip(' 37203-1234 ')).toBe('37203');
        expect(normalizeZip('3720 3')).toBe('37203');
    });

    it('refuses anything that is not a US ZIP', () => {
        expect(normalizeZip('3720')).toBeNull();
        expect(normalizeZip('372033')).toBeNull();
        expect(normalizeZip('M5V2H1')).toBeNull();
        expect(normalizeZip(37203)).toBeNull();
        expect(normalizeZip(null)).toBeNull();
    });
});

describe('readNominatim', () => {
    it('reads the point and a short label from the address', () => {
        const place = readNominatim([
            {
                lat: '36.1485',
                lon: '-86.7916',
                display_name: 'Nashville, Davidson County, Tennessee, United States',
                address: { postcode: '37203', city: 'Nashville', state: 'Tennessee' },
            },
        ]);
        expect(place).toEqual({ lat: 36.1485, lon: -86.7916, label: '37203, Nashville, Tennessee' });
    });

    it('falls back to the long name when the address has no town', () => {
        const place = readNominatim([{ lat: '40', lon: '-75', display_name: 'Somewhere, Pennsylvania' }]);
        expect(place?.label).toBe('Somewhere, Pennsylvania');
    });

    it('answers nothing when the service found nothing, or the point is nonsense', () => {
        expect(readNominatim([])).toBeNull();
        expect(readNominatim(null)).toBeNull();
        expect(readNominatim([{ lat: 'north', lon: '-86' }])).toBeNull();
        expect(readNominatim([{ lat: '120', lon: '-86' }])).toBeNull();
    });
});

describe('readZone', () => {
    it('reads a zone, in the case the database stores', () => {
        expect(readZone({ zone: '7A' })).toBe('7a');
        expect(readZone({ zone: ' 10b ' })).toBe('10b');
    });

    it('answers nothing for a missing or impossible zone', () => {
        expect(readZone({})).toBeNull();
        expect(readZone({ zone: 'warm' })).toBeNull();
        expect(readZone(null)).toBeNull();
    });
});

describe('readZippopotam', () => {
    it('reads a ZIP as its point and a readable label', () => {
        expect(
            readZippopotam(
                {
                    'post code': '37172',
                    places: [{ 'place name': 'Springfield', latitude: '36.5092', longitude: '-86.8850', state: 'Tennessee' }],
                },
                '37172',
            ),
        ).toEqual({ lat: 36.5092, lon: -86.885, label: '37172, Springfield, Tennessee' });
    });

    it('answers nothing for a ZIP it does not know, or a point it cannot use', () => {
        expect(readZippopotam({}, '37172')).toBeNull();
        expect(readZippopotam(null, '37172')).toBeNull();
        expect(readZippopotam({ places: [{ latitude: 'north', longitude: '0' }] }, '37172')).toBeNull();
        expect(readZippopotam({ places: [{ latitude: '120', longitude: '0' }] }, '37172')).toBeNull();
    });
});

describe('readZippopotamCity', () => {
    it('averages the ZIPs a town spans into one point', () => {
        const answer = {
            places: [
                { 'post code': '37076', latitude: '36.20', longitude: '-86.60', 'place name': 'Hermitage' },
                { 'post code': '37077', latitude: '36.30', longitude: '-86.70', 'place name': 'Hermitage' },
            ],
        };
        expect(readZippopotamCity(answer, 'Hermitage', 'TN')).toEqual({
            lat: 36.25,
            lon: -86.65,
            zip: '37076',
            label: 'Hermitage, TN',
        });
    });

    it('answers nothing for a town it does not know', () => {
        expect(readZippopotamCity({}, 'Nowhere', 'TN')).toBeNull();
        expect(readZippopotamCity({ places: [] }, 'Nowhere', 'TN')).toBeNull();
    });
});

describe('readPhoton', () => {
    it('reads a typed place as its point, town and ZIP', () => {
        const answer = {
            features: [
                {
                    geometry: { coordinates: [-86.885, 36.5092] },
                    properties: { name: 'Springfield', city: 'Springfield', state: 'Tennessee', postcode: '37172' },
                },
            ],
        };
        expect(readPhoton(answer)).toEqual({
            lat: 36.5092,
            lon: -86.885,
            label: 'Springfield, Tennessee',
            zip: '37172',
        });
    });

    it('answers nothing when the search found nothing usable', () => {
        expect(readPhoton({ features: [] })).toBeNull();
        expect(readPhoton({})).toBeNull();
        expect(readPhoton(null)).toBeNull();
        expect(readPhoton({ features: [{ geometry: { coordinates: [] } }] })).toBeNull();
    });
});
