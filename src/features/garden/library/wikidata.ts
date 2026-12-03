import { useCallback } from 'react';
import { useAsyncData } from '../../../lib/useAsyncData';

/**
 * More variety names from Wikidata (free, open data, no key; the browser asks
 * query.wikidata.org directly). Only the crop's botanical name and Wikidata's
 * own class ids are sent. Wikidata is strongest for apples, grapes, plums,
 * pears, potatoes and cherries, and thin for most vegetables, so this is a
 * way to find names, not a source of growing detail.
 */

/** Wikidata classes for crops it groups that way, besides the plant's own species. */
const WIKIDATA_CLASSES: Record<string, string[]> = {
    tomato: ['Q109122706'],
    apple: ['Q15731356', 'Q3395974', 'Q3395987', 'Q3029797'],
    grape: ['Q958314', 'Q1639967'],
    pear: ['Q20898395'],
    plum: ['Q115606891'],
    potato: ['Q16682342'],
    cherry: ['Q49621791', 'Q49661826'],
    strawberry: ['Q133300398'],
};

/** "Brassica oleracea var. italica" from "Brassica oleracea var. italica"; the first species of a list; no group notes. */
export function taxonName(botanical: string): string {
    return botanical
        .split(',')[0]
        .replace(/\(.*?\)/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

export interface WikidataVariety {
    id: string;
    name: string;
    description: string | null;
}

/** Turns the query service's answer into names, dropping items with no English name. */
export function readWikidataAnswer(answer: {
    results?: { bindings?: { item?: { value: string }; itemLabel?: { value: string }; desc?: { value: string } }[] };
}): WikidataVariety[] {
    const seen = new Set<string>();
    const out: WikidataVariety[] = [];
    for (const b of answer.results?.bindings ?? []) {
        const id = b.item?.value.split('/').pop() ?? '';
        const name = b.itemLabel?.value.trim() ?? '';
        if (!/^Q\d+$/.test(id) || !name || /^Q\d+$/.test(name) || seen.has(id)) continue;
        seen.add(id);
        out.push({ id, name, description: b.desc?.value ?? null });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
}

function buildQuery(cropKey: string, botanical: string): string {
    const classes = WIKIDATA_CLASSES[cropKey] ?? [];
    // Escape the taxon name for a SPARQL string
    const taxon = taxonName(botanical).replace(/["\\]/g, '');
    const byClass = classes.length ? `{ VALUES ?cls { ${classes.map((c) => `wd:${c}`).join(' ')} } ?item wdt:P31 ?cls } UNION` : '';
    return `SELECT DISTINCT ?item ?itemLabel ?desc WHERE {
  ${byClass}
  { ?sp wdt:P225 "${taxon}" . ?item wdt:P31/wdt:P279* wd:Q4886 . { ?item wdt:P171 ?sp } UNION { ?item wdt:P279 ?sp } }
  OPTIONAL { ?item schema:description ?desc FILTER(lang(?desc) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} LIMIT 3000`;
}

export async function searchWikidata(cropKey: string, botanical: string): Promise<WikidataVariety[]> {
    const url = `https://query.wikidata.org/sparql?query=${encodeURIComponent(buildQuery(cropKey, botanical))}`;
    const response = await fetch(url, { headers: { Accept: 'application/sparql-results+json' }, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error("Wikidata couldn't be reached. Try again in a moment.");
    return readWikidataAnswer(await response.json());
}

/** Wikidata's varieties for a crop, kept for a day once fetched. */
export function useWikidataVarieties(cropKey: string, botanical: string) {
    const load = useCallback(() => searchWikidata(cropKey, botanical), [cropKey, botanical]);
    return useAsyncData(['wikidata-varieties', cropKey], load, undefined, { staleTime: 24 * 60 * 60_000, refetchOnWindowFocus: false });
}

export function wikidataLink(id: string): string {
    return `https://www.wikidata.org/wiki/${id}`;
}
