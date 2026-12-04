import { describe, expect, it } from 'vitest';
import { botanicalName, botanicalNames, fullClassification, italicRank, rankOf, readGbifMatch, readInatTaxon, readPhoto } from './plantTaxa';

const cattleya = {
    id: 782987,
    name: 'Cattleya dowiana',
    rank: 'species',
    preferred_common_name: 'dow\'s cattleya',
    is_active: true,
    ancestors: [
        { rank: 'stateofmatter', name: 'Life' },
        { rank: 'kingdom', name: 'Plantae' },
        { rank: 'family', name: 'Orchidaceae' },
        { rank: 'subfamily', name: 'Epidendroideae' },
        { rank: 'tribe', name: 'Epidendreae' },
        { rank: 'subtribe', name: 'Laeliinae' },
        { rank: 'genus', name: 'Cattleya' },
    ],
    default_photo: { license_code: null, attribution: '(c) Someone, all rights reserved', medium_url: 'https://example.org/1.jpg' },
    taxon_photos: [{ photo: { license_code: 'cc-by', attribution: '(c) Ana, some rights reserved (CC BY)', medium_url: 'https://example.org/2.jpg' } }],
    wikipedia_url: 'http://en.wikipedia.org/wiki/Cattleya_dowiana',
    wikipedia_summary: '<i><b>Cattleya dowiana</b></i> is a species of orchid &amp; more.',
    children: [
        { id: 2, name: 'Cattleya dowiana aurea', rank: 'variety', is_active: true },
        { id: 3, name: 'Cattleya dowiana old', rank: 'variety', is_active: false },
    ],
};

describe('reading iNaturalist', () => {
    it('keeps the whole classification and the in-between ranks', () => {
        const t = readInatTaxon(cattleya);
        expect(t.ancestors.map((a) => a.rank)).toEqual(['kingdom', 'family', 'subfamily', 'tribe', 'subtribe', 'genus']);
        expect(rankOf(fullClassification(t), 'subtribe')).toBe('Laeliinae');
        expect(fullClassification(t).at(-1)).toEqual({ rank: 'species', name: 'Cattleya dowiana' });
        expect(t.commonName).toBe("Dow's cattleya");
    });

    it('shows only openly licensed photos, credited', () => {
        const t = readInatTaxon(cattleya);
        expect(t.photo).toEqual({ url: 'https://example.org/2.jpg', credit: '(c) Ana, some rights reserved (CC BY)', license: 'cc-by' });
        expect(readPhoto({ license_code: null, medium_url: 'https://x/y.jpg' })).toBeNull();
    });

    it('turns the summary into plain text and drops retired names', () => {
        const t = readInatTaxon(cattleya);
        expect(t.summary).toBe('Cattleya dowiana is a species of orchid & more.');
        expect(t.wikipediaUrl).toBe('https://en.wikipedia.org/wiki/Cattleya_dowiana');
        expect(t.children.map((c) => c.name)).toEqual(['Cattleya dowiana aurea']);
    });
});

describe('writing names', () => {
    it('adds the botanical rank words below species', () => {
        expect(botanicalName('Cattleya dowiana aurea', 'variety')).toBe('Cattleya dowiana var. aurea');
        expect(botanicalName('Phalaenopsis amabilis amabilis', 'subspecies')).toBe('Phalaenopsis amabilis subsp. amabilis');
        expect(botanicalName('Begonia rex', 'species')).toBe('Begonia rex');
        expect(botanicalName('Cattleya dowiana var. aurea', 'variety')).toBe('Cattleya dowiana var. aurea');
    });

    it('italicises genus and below only', () => {
        expect(italicRank('genus')).toBe(true);
        expect(italicRank('variety')).toBe(true);
        expect(italicRank('family')).toBe(false);
    });
});

describe('reading GBIF', () => {
    it('splits off the authorship', () => {
        const g = readGbifMatch({ usageKey: 2801202, scientificName: 'Cattleya dowiana Bateman & Rchb.f.', canonicalName: 'Cattleya dowiana', status: 'ACCEPTED', matchType: 'EXACT' });
        expect(g).toMatchObject({ key: 2801202, authorship: 'Bateman & Rchb.f.', status: 'accepted' });
        expect(readGbifMatch({ matchType: 'NONE' })).toBeNull();
    });
});

describe('crop guide names', () => {
    it('splits and writes out abbreviated genera', () => {
        expect(botanicalNames('Cucurbita maxima, C. moschata, C. pepo')).toEqual(['Cucurbita maxima', 'Cucurbita moschata', 'Cucurbita pepo']);
        expect(botanicalNames('Prunus avium (sweet), P. cerasus (tart)')).toEqual(['Prunus avium', 'Prunus cerasus']);
        expect(botanicalNames('Vitis vinifera, V. labrusca and hybrids')).toEqual(['Vitis vinifera', 'Vitis labrusca']);
    });
    it('drops notes, groups and vague words', () => {
        expect(botanicalNames('Allium ampeloprasum (Porrum group)')).toEqual(['Allium ampeloprasum']);
        expect(botanicalNames('Mentha species (spearmint M. spicata, peppermint M. × piperita)')).toEqual(['Mentha']);
        expect(botanicalNames('Rubus subgenus Rubus')).toEqual(['Rubus']);
        expect(botanicalNames('Brassica oleracea var. italica')).toEqual(['Brassica oleracea var. italica']);
        expect(botanicalNames('Lavandula angustifolia (English), L. × intermedia (lavandin)')).toEqual(['Lavandula angustifolia', 'Lavandula × intermedia']);
    });
});
