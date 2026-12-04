import { describe, expect, it } from 'vitest';
import { CROPS } from '../guide';
import { GREENS_VARIETIES } from './varieties/greens';
import { NIGHTSHADE_VARIETIES } from './varieties/nightshades';
import { ROOTS_VARIETIES } from './varieties/roots';
import { VINE_VARIETIES } from './varieties/vines';
import { FRUIT_VARIETIES } from './varieties/fruit';
import { HERB_VARIETIES } from './varieties/herbs';

/** Every curated family; add each new file here. */
const ALL = { ...NIGHTSHADE_VARIETIES, ...GREENS_VARIETIES, ...ROOTS_VARIETIES, ...VINE_VARIETIES, ...FRUIT_VARIETIES, ...HERB_VARIETIES };
import { readWikidataAnswer, taxonName } from './wikidataRead';

describe('curated varieties', () => {
    it('only list crops the guide knows, with no repeated names', () => {
        const keys = new Set(CROPS.map((c) => c.key));
        for (const [cropKey, list] of Object.entries(ALL)) {
            expect(keys.has(cropKey), cropKey).toBe(true);
            const names = list.map((v) => v.name.toLowerCase());
            expect(new Set(names).size, cropKey).toBe(names.length);
            for (const v of list) {
                expect(v.flavor && v.use && v.type, `${cropKey}: ${v.name}`).toBeTruthy();
                if (v.days) expect(v.days, v.name).toBeGreaterThan(20);
            }
        }
    });

    it('give every hot pepper its heat', () => {
        for (const v of NIGHTSHADE_VARIETIES['hot-pepper']) expect(v.heat, v.name).toBeTruthy();
    });
});

describe('coverage', () => {
    it('gives every crop in the guide a curated list', () => {
        for (const crop of CROPS) expect(ALL[crop.key]?.length, crop.key).toBeGreaterThan(0);
    });
});

describe('the family index', () => {
    it('loads every curated crop from the file that has it', async () => {
        const { loadVarieties } = await import('./varieties/load');
        for (const [cropKey, list] of Object.entries(ALL)) {
            expect((await loadVarieties(cropKey)).length, cropKey).toBe(list.length);
        }
    });
});

describe('Wikidata', () => {
    it('reads the botanical name to search for', () => {
        expect(taxonName('Solanum lycopersicum')).toBe('Solanum lycopersicum');
        expect(taxonName('Capsicum annuum, C. chinense, C. frutescens')).toBe('Capsicum annuum');
        expect(taxonName('Brassica oleracea (Acephala group)')).toBe('Brassica oleracea');
        expect(taxonName('Fragaria × ananassa')).toBe('Fragaria × ananassa');
    });

    it('keeps named items once each, sorted, and drops unnamed ones', () => {
        const answer = {
            results: {
                bindings: [
                    { item: { value: 'http://www.wikidata.org/entity/Q2' }, itemLabel: { value: 'Green Zebra' }, desc: { value: 'tomato cultivar' } },
                    { item: { value: 'http://www.wikidata.org/entity/Q3' }, itemLabel: { value: 'Q3' } },
                    { item: { value: 'http://www.wikidata.org/entity/Q1' }, itemLabel: { value: 'Azoychka' } },
                    { item: { value: 'http://www.wikidata.org/entity/Q2' }, itemLabel: { value: 'Green Zebra' } },
                ],
            },
        };
        expect(readWikidataAnswer(answer)).toEqual([
            { id: 'Q1', name: 'Azoychka', description: null },
            { id: 'Q2', name: 'Green Zebra', description: 'tomato cultivar' },
        ]);
    });
});
