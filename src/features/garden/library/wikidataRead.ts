/*
  Reading Wikidata's answers, with no database or app imports, so tests load
  it on their own (varieties.test.ts). Fetching lives in wikidata.ts.
*/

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

export function wikidataLink(id: string): string {
    return `https://www.wikidata.org/wiki/${id}`;
}
