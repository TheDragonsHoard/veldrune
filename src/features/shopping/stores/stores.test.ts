import { describe, expect, it } from 'vitest';
import {
    addressLine,
    branchDetail,
    branchLabel,
    chainsNear,
    formatMiles,
    isKroger,
    searchChains,
    storeChoices,
    storeForChain,
    storeForLabel,
    type DirectoryPlace,
} from './storeMath';

function place(id: string, chain: string, km: number, extra: Partial<DirectoryPlace> = {}): DirectoryPlace {
    return {
        id,
        chain,
        name: chain,
        address: null,
        city: null,
        state: null,
        postal: null,
        lat: 36,
        lon: -86,
        km,
        hours: null,
        source: 'osm',
        ...extra,
    };
}

const stores = [
    { id: 's1', name: 'Kroger', following: true },
    { id: 's2', name: 'Food Lion', following: false },
    { id: 's3', name: 'Walmart', following: true },
];

describe('storeChoices', () => {
    it('offers the stores followed, plus a saved choice no longer followed', () => {
        expect(storeChoices(stores).map((s) => s.id)).toEqual(['s1', 's3']);
        expect(storeChoices(stores, 's2').map((s) => s.id)).toEqual(['s1', 's2', 's3']);
        expect(storeChoices(stores, '').map((s) => s.id)).toEqual(['s1', 's3']);
    });
});

describe('chainsNear', () => {
    const places = [
        place('node/1', 'Kroger', 3.2, { address: '2201 21st Ave S' }),
        place('node/2', 'Aldi', 1.1),
        place('node/3', 'Kroger', 0.8, { address: '4560 Lebanon Pike', city: 'Hermitage' }),
        place('node/4', 'kroger', 5),
    ];

    it('groups by chain, whatever the spelling, the nearest chain and branch first', () => {
        const chains = chainsNear(places);
        expect(chains.map((c) => c.chain)).toEqual(['Kroger', 'Aldi']);
        expect(chains[0].places.map((p) => p.id)).toEqual(['node/3', 'node/1', 'node/4']);
        expect(chains[0].nearestKm).toBe(0.8);
    });

    it('searches chain names, and branches by street or town', () => {
        const chains = chainsNear(places);
        expect(searchChains(chains, '').length).toBe(2);
        expect(searchChains(chains, 'ALDI').map((c) => c.chain)).toEqual(['Aldi']);
        const inTown = searchChains(chains, 'kroger hermitage');
        expect(inTown.map((c) => c.chain)).toEqual(['Kroger']);
        expect(inTown[0].places.map((p) => p.id)).toEqual(['node/3']);
        expect(searchChains(chains, 'publix')).toEqual([]);
    });
});

describe('matching stores', () => {
    it('finds the household store for a chain or a deal label', () => {
        expect(storeForChain(stores, 'KROGER')?.id).toBe('s1');
        expect(storeForChain(stores, 'Publix')).toBeUndefined();
        expect(storeForLabel(stores, 'Kroger, 2201 21st Ave S')?.id).toBe('s1');
        expect(storeForLabel(stores, 'Walmart Supercenter')?.id).toBe('s3');
        expect(storeForLabel(stores, 'Krogerville Market')).toBeUndefined();
        expect(storeForLabel(stores, null)).toBeUndefined();
    });

    it('knows Kroger by name', () => {
        expect(isKroger('Kroger Marketplace')).toBe(true);
        expect(isKroger('Fred Meyer')).toBe(false);
    });
});

describe('words for places', () => {
    it('reads distances in miles', () => {
        expect(formatMiles(0.1)).toBe('under 0.1 mi');
        expect(formatMiles(1.609344)).toBe('1.0 mi');
        expect(formatMiles(32.18688)).toBe('20 mi');
    });

    it('writes a branch line once', () => {
        expect(addressLine({ address: '2201 21st Ave S', city: 'Nashville' })).toBe('2201 21st Ave S, Nashville');
        expect(addressLine({ address: null, city: null })).toBeNull();
        expect(branchLabel({ name: 'Kroger', address: '2201 21st Ave S', city: 'Nashville' })).toBe(
            'Kroger, 2201 21st Ave S, Nashville',
        );
        expect(branchLabel({ name: 'Kroger, 2201 21st Ave S, Nashville', address: '2201 21st Ave S', city: 'Nashville' })).toBe(
            'Kroger, 2201 21st Ave S, Nashville',
        );
    });

    it('leaves the store name off a branch beside its store', () => {
        expect(branchDetail({ name: 'Kroger', address: '2201 21st Ave S', city: 'Nashville' }, 'Kroger')).toBe(
            '2201 21st Ave S, Nashville',
        );
        expect(branchDetail({ name: 'Kroger Marketplace', address: '4560 Lebanon Pike', city: 'Hermitage' }, 'Kroger')).toBe(
            'Kroger Marketplace, 4560 Lebanon Pike, Hermitage',
        );
        expect(branchDetail({ name: 'Kroger', address: null, city: null }, 'Kroger')).toBe('');
        expect(branchDetail({ name: 'Kroger', address: '2201 21st Ave S', city: 'Nashville' }, null)).toBe(
            'Kroger, 2201 21st Ave S, Nashville',
        );
    });
});
