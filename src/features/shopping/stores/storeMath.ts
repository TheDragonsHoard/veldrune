/*
  Store picker rules with no database import, so tests load them
  (stores.test.ts): which shops near a place belong to which chain, what a
  search matches, how far away reads, and where a found deal belongs.
*/
import {
    chainKey,
    distanceKm,
    type DirectoryOrigin,
    type DirectoryPlace,
} from '../../../../supabase/functions/_shared/storeDirectory.ts';

export { chainKey, distanceKm, type DirectoryOrigin, type DirectoryPlace };

/** A store the household has (stores, store_picker_phase73). */
export interface StoreRow {
    id: string;
    name: string;
    created_by: string | null;
    following: boolean;
}

/** One branch the household chose (store_branches). */
export interface BranchRow {
    id: string;
    store_id: string;
    source: 'osm' | 'kroger' | 'manual';
    source_id: string | null;
    name: string;
    address: string | null;
    city: string | null;
    state: string | null;
    postal_code: string | null;
    lat: number | null;
    lon: number | null;
    created_at: string;
}

/** Kroger's own branch, from its API through find-deals. */
export interface KrogerBranch {
    id: string;
    label: string;
    name: string;
    address: string | null;
    city: string | null;
    state: string | null;
    postal: string | null;
    lat: number | null;
    lon: number | null;
}

/** Kroger prices come from at most this many branches (add_store_branch checks it too). */
export const MAX_KROGER_BRANCHES = 3;

export function isKroger(chain: string): boolean {
    return /\bkroger\b/i.test(chain);
}

/**
 * The stores a store choice offers: the ones followed, plus the one already
 * chosen if the household stopped following it, so a saved choice still shows.
 */
export function storeChoices<T extends { id: string; following: boolean }>(stores: T[], current?: string | null): T[] {
    return stores.filter((s) => s.following || s.id === current);
}

/** "0.4 mi", "12 mi": miles, since the app's addresses are American. */
export function formatMiles(km: number): string {
    const miles = km / 1.609344;
    if (miles < 0.1) return 'under 0.1 mi';
    return miles < 10 ? `${miles.toFixed(1)} mi` : `${Math.round(miles)} mi`;
}

/** One line for a branch's address: "2201 21st Ave S, Nashville". */
export function addressLine(place: { address: string | null; city: string | null }): string | null {
    return [place.address, place.city].filter(Boolean).join(', ') || null;
}

/** A chain near the starting point, with its branches nearest first. */
export interface ChainNear {
    chain: string;
    key: string;
    places: DirectoryPlace[];
    nearestKm: number;
}

/** The places grouped by chain, the chain with the nearest branch first. */
export function chainsNear(places: DirectoryPlace[]): ChainNear[] {
    const byKey = new Map<string, ChainNear>();
    for (const place of places) {
        const key = chainKey(place.chain);
        const chain = byKey.get(key) ?? { chain: place.chain, key, places: [], nearestKm: place.km };
        chain.places.push(place);
        chain.nearestKm = Math.min(chain.nearestKm, place.km);
        byKey.set(key, chain);
    }
    for (const chain of byKey.values()) chain.places.sort((a, b) => a.km - b.km);
    return [...byKey.values()].sort((a, b) => a.nearestKm - b.nearestKm || a.chain.localeCompare(b.chain));
}

/**
 * The chains a search matches: every word typed must be in the chain's name,
 * a branch's name, its street or its town. An empty search matches all.
 */
export function searchChains(chains: ChainNear[], query: string): ChainNear[] {
    const words = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (words.length === 0) return chains;
    const out: ChainNear[] = [];
    for (const chain of chains) {
        const chainText = chainKey(chain.chain);
        if (words.every((w) => chainText.includes(w))) {
            out.push(chain);
            continue;
        }
        const places = chain.places.filter((p) => {
            const text = `${chainText} ${p.name} ${p.address ?? ''} ${p.city ?? ''} ${p.postal ?? ''}`.toLowerCase();
            return words.every((w) => text.includes(w));
        });
        if (places.length) out.push({ ...chain, places });
    }
    return out;
}

/** The household's store for a chain, matched the way people write names. */
export function storeForChain<T extends { name: string }>(stores: T[], chain: string): T | undefined {
    const key = chainKey(chain);
    return stores.find((s) => chainKey(s.name) === key);
}

/**
 * The household's store a deal's store label belongs to: the longest store
 * name the label starts with ("Kroger, 2201 21st Ave S" is Kroger).
 */
export function storeForLabel<T extends { name: string }>(stores: T[], label: string | null): T | undefined {
    if (!label) return undefined;
    const text = chainKey(label);
    return stores
        .filter((s) => {
            const key = chainKey(s.name);
            return key.length > 0 && (text === key || text.startsWith(`${key} `));
        })
        .sort((a, b) => b.name.length - a.name.length)[0];
}

/** The text a branch chip shows: its name, then where, unless the name already says it. */
export function branchLabel(branch: Pick<BranchRow, 'name' | 'address' | 'city'>): string {
    const where = addressLine(branch);
    return where && !branch.name.includes(where) ? `${branch.name}, ${where}` : branch.name;
}
