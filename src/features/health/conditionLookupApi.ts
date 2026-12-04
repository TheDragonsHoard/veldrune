import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { readConditions, readTopics, type FoundCondition, type HealthTopic } from './conditionLookup';

/*
  The National Library of Medicine lookups (conditionLookup.ts reads the
  answers). Asked from the browser; only the typed words, or a chosen code, are
  sent. Kept a day, since the lists change rarely.
*/

const DAY = 24 * 60 * 60_000;
const NO_CONDITIONS: FoundCondition[] = [];
const NO_TOPICS: HealthTopic[] = [];

async function searchConditions(terms: string): Promise<FoundCondition[]> {
    const url = new URL('https://clinicaltables.nlm.nih.gov/api/conditions/v3/search');
    url.searchParams.set('terms', terms);
    url.searchParams.set('maxList', '12');
    url.searchParams.set('df', 'consumer_name,primary_name');
    url.searchParams.set('ef', 'icd10cm_codes,synonyms,info_link_data');
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error("The National Library of Medicine couldn't be reached. Try again in a moment.");
    return readConditions(await res.json());
}

/** Conditions matching what's typed (two letters or more). */
export function useConditionSearch(terms: string) {
    const q = terms.trim();
    const load = useCallback(() => searchConditions(q), [q]);
    const query = useAsyncData(['condition-search', q.toLowerCase()], load, undefined, {
        enabled: q.length >= 2,
        staleTime: DAY,
        refetchOnWindowFocus: false,
    });
    return { results: q.length >= 2 ? (query.data ?? NO_CONDITIONS) : NO_CONDITIONS, loading: q.length >= 2 && query.loading, error: query.error };
}

async function fetchTopics(code: string): Promise<HealthTopic[]> {
    const url = new URL('https://connect.medlineplus.gov/service');
    url.searchParams.set('mainSearchCriteria.v.cs', '2.16.840.1.113883.6.90');
    url.searchParams.set('mainSearchCriteria.v.c', code);
    url.searchParams.set('knowledgeResponseType', 'application/json');
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error("MedlinePlus couldn't be reached right now.");
    return readTopics(await res.json());
}

/** MedlinePlus's plain-language pages for an ICD-10 code. */
export function useHealthTopics(code: string | null | undefined) {
    const c = (code ?? '').trim();
    const load = useCallback(() => fetchTopics(c), [c]);
    const query = useAsyncData(['health-topics', c], load, undefined, { enabled: !!c, staleTime: DAY, refetchOnWindowFocus: false });
    return { topics: c ? (query.data ?? NO_TOPICS) : NO_TOPICS, loading: !!c && query.loading, error: query.error };
}
