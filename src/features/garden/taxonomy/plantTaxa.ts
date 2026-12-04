/*
  Plant names, precisely (Dec 4, 2026). Reading iNaturalist's and GBIF's
  answers, with no app imports so tests load it (plantTaxa.test.ts); fetching
  is in plantTaxaApi.ts.

  iNaturalist (api.inaturalist.org, free, no key) gives the whole
  classification, including the in-between ranks most lists skip (subfamily,
  tribe, subtribe, section) and the ranks below species (subspecies, variety,
  form, hybrid), plus common names, a Wikipedia summary and photos. GBIF
  (api.gbif.org, free, no key) gives the name's author and whether it's the
  accepted name today. Only the name typed or picked is sent to either.
*/

export interface TaxonRankName {
    rank: string;
    name: string;
}

export interface TaxonPhoto {
    url: string;
    /** "(c) Name, some rights reserved (CC BY-NC)" as iNaturalist gives it. */
    credit: string;
    license: string;
}

export interface Taxon {
    inatId: number;
    name: string;
    rank: string;
    commonName: string | null;
    /** Kingdom down to the taxon's parent. */
    ancestors: TaxonRankName[];
    photo: TaxonPhoto | null;
    wikipediaUrl: string | null;
    /** Plain text, no markup. */
    summary: string | null;
    /** Subspecies, varieties, forms and species under it, when loaded. */
    children: { inatId: number; name: string; rank: string; commonName: string | null }[];
    /** Taxa it was merged into, when this name is no longer used there. */
    active: boolean;
}

export interface GbifName {
    key: number;
    scientificName: string;
    authorship: string | null;
    status: string;
    /** The accepted name when this one is a synonym. */
    acceptedName: string | null;
    matchType: string;
}

/**
 * Photos people may see here: Creative Commons only, credited. NC (non-
 * commercial) licences are fine while Veldrune earns nothing; if that
 * changes, drop the -nc ones from this list.
 */
export const OPEN_LICENSES = ['cc0', 'cc-by', 'cc-by-sa', 'cc-by-nd', 'cc-by-nc', 'cc-by-nc-sa', 'cc-by-nc-nd'];

/** Ranks from the top, for ordering and for showing which ones matter most. */
export const RANK_ORDER = [
    'kingdom', 'subkingdom', 'phylum', 'subphylum', 'superclass', 'class', 'subclass', 'superorder', 'order', 'suborder',
    'superfamily', 'family', 'subfamily', 'supertribe', 'tribe', 'subtribe', 'genus', 'genushybrid', 'subgenus', 'section',
    'subsection', 'series', 'complex', 'species', 'hybrid', 'subspecies', 'variety', 'form', 'infrahybrid',
];

const RANK_LABELS: Record<string, string> = {
    genushybrid: 'Hybrid genus',
    infrahybrid: 'Hybrid',
    form: 'Form',
    variety: 'Variety',
    subspecies: 'Subspecies',
    complex: 'Species complex',
};

export function rankLabel(rank: string): string {
    return RANK_LABELS[rank] ?? rank.charAt(0).toUpperCase() + rank.slice(1);
}

/** Below species: shown with its rank word ("Cattleya dowiana var. aurea"). */
export function isBelowSpecies(rank: string): boolean {
    return ['subspecies', 'variety', 'form', 'infrahybrid'].includes(rank);
}

/**
 * The botanical way to write a name: iNaturalist gives "Phalaenopsis amabilis
 * amabilis" for a subspecies; botanists write "subsp.", "var." and "f.".
 */
export function botanicalName(name: string, rank: string): string {
    const marker = rank === 'subspecies' ? 'subsp.' : rank === 'variety' ? 'var.' : rank === 'form' ? 'f.' : null;
    const words = name.trim().split(/\s+/);
    if (!marker || words.length < 3 || words.includes(marker)) return name.trim();
    return [...words.slice(0, 2), marker, ...words.slice(2)].join(' ');
}

/** Ranks written in italics by convention: genus and below. */
export function italicRank(rank: string): boolean {
    return RANK_ORDER.indexOf(rank) >= RANK_ORDER.indexOf('genus');
}

function stripTags(html: string): string {
    return html
        .replace(/<[^>]*>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

interface InatPhoto {
    license_code?: string | null;
    attribution?: string;
    medium_url?: string;
    square_url?: string;
    url?: string;
}

interface InatTaxon {
    id: number;
    name: string;
    rank: string;
    preferred_common_name?: string;
    is_active?: boolean;
    ancestors?: { rank: string; name: string }[];
    default_photo?: InatPhoto | null;
    taxon_photos?: { photo: InatPhoto }[];
    wikipedia_url?: string | null;
    wikipedia_summary?: string | null;
    children?: InatTaxon[];
}

export function readPhoto(photo: InatPhoto | null | undefined): TaxonPhoto | null {
    if (!photo || !photo.license_code || !OPEN_LICENSES.includes(photo.license_code)) return null;
    const url = photo.medium_url ?? photo.url?.replace('/square.', '/medium.') ?? photo.square_url;
    if (!url || !url.startsWith('https://')) return null;
    return { url, credit: photo.attribution ?? 'iNaturalist', license: photo.license_code };
}

/** The first openly licensed photo of a taxon, if any. */
function firstPhoto(t: InatTaxon): TaxonPhoto | null {
    return readPhoto(t.default_photo) ?? t.taxon_photos?.map((p) => readPhoto(p.photo)).find(Boolean) ?? null;
}

export function readInatTaxon(t: InatTaxon): Taxon {
    return {
        inatId: t.id,
        name: t.name,
        rank: t.rank,
        commonName: t.preferred_common_name ? t.preferred_common_name.charAt(0).toUpperCase() + t.preferred_common_name.slice(1) : null,
        ancestors: (t.ancestors ?? []).filter((a) => a.rank !== 'stateofmatter').map((a) => ({ rank: a.rank, name: a.name })),
        photo: firstPhoto(t),
        wikipediaUrl: t.wikipedia_url && t.wikipedia_url.startsWith('http') ? t.wikipedia_url.replace(/^http:/, 'https:') : null,
        summary: t.wikipedia_summary ? stripTags(t.wikipedia_summary) || null : null,
        children: (t.children ?? [])
            .filter((c) => c.is_active !== false)
            .map((c) => ({ inatId: c.id, name: c.name, rank: c.rank, commonName: c.preferred_common_name ?? null }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        active: t.is_active !== false,
    };
}

/** Search results: plants only, active names, most specific at the end of ties. */
export function readInatSearch(answer: { results?: InatTaxon[] }): Taxon[] {
    return (answer.results ?? [])
        .filter((t) => t.is_active !== false)
        .map(readInatTaxon);
}

export function readGbifMatch(answer: {
    usageKey?: number;
    scientificName?: string;
    canonicalName?: string;
    status?: string;
    matchType?: string;
    species?: string;
    acceptedUsageKey?: number;
}, acceptedName: string | null = null): GbifName | null {
    if (!answer.usageKey || answer.matchType === 'NONE' || !answer.scientificName) return null;
    const canonical = answer.canonicalName ?? '';
    const authorship = answer.scientificName.startsWith(canonical) ? answer.scientificName.slice(canonical.length).trim() || null : null;
    return {
        key: answer.usageKey,
        scientificName: answer.scientificName,
        authorship,
        status: (answer.status ?? 'UNKNOWN').toLowerCase().replace(/_/g, ' '),
        acceptedName,
        matchType: answer.matchType ?? 'EXACT',
    };
}

/** The whole classification with the taxon itself last, as stored on a houseplant. */
export function fullClassification(t: Pick<Taxon, 'ancestors' | 'name' | 'rank'>): TaxonRankName[] {
    return [...t.ancestors, { rank: t.rank, name: t.name }];
}

/** A rank's name from a stored classification ("family" → "Orchidaceae"). */
export function rankOf(classification: TaxonRankName[], rank: string): string | null {
    return classification.find((c) => c.rank === rank)?.name ?? null;
}

export function inatLink(id: number): string {
    return `https://www.inaturalist.org/taxa/${id}`;
}

export function gbifLink(key: number): string {
    return `https://www.gbif.org/species/${key}`;
}

/** Plants of the World Online (Kew), for distribution and synonyms. */
export function powoLink(name: string): string {
    return `https://powo.science.kew.org/results?q=${encodeURIComponent(name)}`;
}

/**
 * The separate names in a crop guide's botanical line, ready to look up:
 * "Cucurbita maxima, C. moschata, C. pepo" gives three, the abbreviated genus
 * written out; notes in brackets, "and hybrids" and "species" are dropped.
 */
export function botanicalNames(line: string): string[] {
    const plain = line
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\band hybrids\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    let genus = '';
    const names: string[] = [];
    for (const part of plain.split(',')) {
        let name = part.trim().replace(/\s+species$/, '');
        const sub = /^\S+ subgenus (\S+)$/.exec(name);
        if (sub) name = sub[1];
        const short = /^([A-Z])\.\s+(.+)$/.exec(name);
        if (short && genus.startsWith(short[1])) name = `${genus} ${short[2]}`;
        if (!name) continue;
        genus = name.split(' ')[0];
        if (!names.includes(name)) names.push(name);
    }
    return names;
}
