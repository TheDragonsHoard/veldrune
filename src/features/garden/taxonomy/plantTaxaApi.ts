import { useCallback } from 'react';
import { useAsyncData } from '../../../lib/useAsyncData';
import { readGbifMatch, readInatSearch, readInatTaxon, type GbifName, type Taxon } from './plantTaxa';

/*
  Looking plants up on iNaturalist and GBIF from the browser (both free, no
  key, open to browsers). Answers are kept a day; names change rarely. Only
  the name typed or picked leaves Veldrune.
*/

const INAT = 'https://api.inaturalist.org/v1';
const GBIF = 'https://api.gbif.org/v1';
/** iNaturalist's id for the plant kingdom, so searches find plants only. */
const PLANTAE = 47126;
const DAY = 24 * 60 * 60_000;

async function getJson<T>(url: string, what: string): Promise<T> {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`${what} couldn't be reached (${res.status}). Try again in a moment.`);
    return res.json() as Promise<T>;
}

export async function searchTaxa(query: string): Promise<Taxon[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    const answer = await getJson<{ results?: Parameters<typeof readInatSearch>[0]['results'] }>(
        `${INAT}/taxa/autocomplete?q=${encodeURIComponent(q)}&taxon_id=${PLANTAE}&is_active=true&per_page=15&locale=en`,
        'iNaturalist',
    );
    return readInatSearch(answer);
}

export async function fetchTaxon(id: number): Promise<Taxon | null> {
    const answer = await getJson<{ results?: Parameters<typeof readInatTaxon>[0][] }>(`${INAT}/taxa/${id}?locale=en`, 'iNaturalist');
    const t = answer.results?.[0];
    return t ? readInatTaxon(t) : null;
}

/** The taxon a botanical name goes by, if iNaturalist knows that exact name. */
export async function findTaxonByName(name: string): Promise<Taxon | null> {
    const clean = name.replace(/\b(subsp|var|f)\.\s*/g, '').replace(/\s+/g, ' ').trim();
    const results = await searchTaxa(clean);
    const exact = results.find((t) => t.name.toLowerCase() === clean.toLowerCase());
    return exact ? fetchTaxon(exact.inatId) : null;
}

export async function matchGbif(name: string): Promise<GbifName | null> {
    const answer = await getJson<Parameters<typeof readGbifMatch>[0]>(`${GBIF}/species/match?kingdom=Plantae&name=${encodeURIComponent(name)}`, 'GBIF');
    let accepted: string | null = null;
    if (answer.acceptedUsageKey && answer.status && answer.status !== 'ACCEPTED') {
        const acc = await getJson<{ scientificName?: string }>(`${GBIF}/species/${answer.acceptedUsageKey}`, 'GBIF').catch(() => null);
        accepted = acc?.scientificName ?? null;
    }
    return readGbifMatch(answer, accepted);
}

const NO_TAXA: Taxon[] = [];

export function useTaxonSearch(query: string) {
    const q = query.trim().toLowerCase();
    const load = useCallback(() => searchTaxa(q), [q]);
    const result = useAsyncData(['taxon-search', q], load, undefined, { enabled: q.length >= 2, staleTime: DAY, refetchOnWindowFocus: false });
    return { results: result.data ?? NO_TAXA, loading: q.length >= 2 && result.loading, error: result.error };
}

export function useTaxon(id: number | null) {
    const load = useCallback(() => (id ? fetchTaxon(id) : Promise.resolve(null)), [id]);
    return useAsyncData(['taxon', id], load, undefined, { enabled: Boolean(id), staleTime: DAY, refetchOnWindowFocus: false });
}

export function useTaxonByName(name: string | null) {
    const load = useCallback(() => (name ? findTaxonByName(name) : Promise.resolve(null)), [name]);
    return useAsyncData(['taxon-by-name', name], load, undefined, { enabled: Boolean(name), staleTime: DAY, refetchOnWindowFocus: false });
}

export function useGbifName(name: string | null) {
    const load = useCallback(() => (name ? matchGbif(name) : Promise.resolve(null)), [name]);
    return useAsyncData(['gbif-name', name], load, undefined, { enabled: Boolean(name), staleTime: DAY, refetchOnWindowFocus: false });
}
