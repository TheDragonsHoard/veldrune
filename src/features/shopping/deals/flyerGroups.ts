import type { StoreRow } from '../stores/storeMath';
import type { FlippData, Flyer, FlyerItem } from './flippApi';
import { storeForMerchant } from './storeMatch';

/** One store's flyer sales, ready to list. */
export interface FlyerGroup {
    store: StoreRow;
    flyer: Flyer;
    items: FlyerItem[];
}

/** The words of a search box, lower case, each one matched on its own. */
export function searchWords(query: string): string[] {
    return query
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
}

/** Whether every word of the search is somewhere in the text, in any order. */
export function matchesWords(text: string, words: string[]): boolean {
    const haystack = text.toLowerCase();
    return words.every((word) => haystack.includes(word));
}

/**
 * The flyer sales, one group per store the household follows.
 *
 * The store choice is the flyer tab's (an empty list means every store Flipp
 * sent), and a chain the household stopped following is left out, the way the
 * list's store choices and the deals are. A store that sent two books shows
 * the bigger one. Groups with nothing left after the search are dropped, so a
 * search never leaves an empty heading. Kept free of the database and the
 * browser so the rules can be tested on their own, and shared by the Deals and
 * Weekly ad tabs so the two can't show different flyers.
 */
export function groupFlyerSales(data: FlippData | null | undefined, stores: StoreRow[], query = ''): FlyerGroup[] {
    if (!data?.enabled) return [];
    const chosen = new Set(data.merchants);
    const words = searchWords(query);
    const following = stores.filter((store) => store.following);

    const groups = new Map<string, FlyerGroup>();
    for (const flyer of data.flyers) {
        if (chosen.size > 0 && !chosen.has(flyer.merchant)) continue;
        const store = storeForMerchant(flyer.merchant, following);
        if (!store) continue;
        const held = groups.get(store.id);
        if (!held || flyer.itemCount > held.flyer.itemCount) groups.set(store.id, { store, flyer, items: [] });
    }

    for (const group of groups.values()) {
        group.items = data.items.filter(
            (item) =>
                item.flyerId === group.flyer.flyerId &&
                matchesWords(`${item.name} ${item.brand ?? ''}`, words),
        );
    }

    return [...groups.values()]
        .filter((group) => group.items.length > 0)
        .sort((a, b) => a.store.name.localeCompare(b.store.name));
}
