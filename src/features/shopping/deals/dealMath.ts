/**
 * Deal rules with no database import, so tests can load them: matching items
 * the way the database does, grouping found deals, and where an item has been
 * cheapest in the household's own history.
 */

/** The database's ingredient_key(): lower case, single spaces, simple singular. */
export function itemKey(name: string): string {
    const w = name.trim().toLowerCase().replace(/\s+/g, ' ');
    if (/[a-z]{2}ies$/.test(w)) return w.replace(/ies$/, 'y');
    if (/(ss|x|ch|sh|o)es$/.test(w)) return w.replace(/es$/, '');
    if (/[a-z]{2}[^s]s$/.test(w)) return w.replace(/s$/, '');
    return w;
}

export type DealReason = 'list' | 'pinned' | 'usual';
export type DealSource = 'kroger' | 'open_prices' | 'provider' | 'flipp';

export interface Deal {
    id: string;
    item_key: string;
    item_name: string;
    reason: DealReason;
    source: DealSource;
    product_name: string;
    brand: string | null;
    size: string | null;
    store_label: string | null;
    sale_cents: number;
    regular_cents: number | null;
    seen_on: string | null;
    link: string | null;
    /** The chosen branch it was priced at (store_branches), or null for a store-wide or reported price. */
    branch_id: string | null;
}

/** Whole percent off, or null without a regular price. */
export function percentOff(deal: Pick<Deal, 'sale_cents' | 'regular_cents'>): number | null {
    if (!deal.regular_cents || deal.regular_cents <= deal.sale_cents) return null;
    return Math.round(((deal.regular_cents - deal.sale_cents) / deal.regular_cents) * 100);
}

export interface DealGroup {
    itemKey: string;
    itemName: string;
    reason: DealReason;
    deals: Deal[];
}

const REASON_ORDER: Record<DealReason, number> = { list: 0, pinned: 1, usual: 2 };

/** One group per watched item, best deal first; items on the list first, then pins, then usuals. */
export function groupDeals(deals: Deal[]): DealGroup[] {
    const groups = new Map<string, DealGroup>();
    for (const deal of deals) {
        const group = groups.get(deal.item_key) ?? { itemKey: deal.item_key, itemName: deal.item_name, reason: deal.reason, deals: [] };
        group.deals.push(deal);
        groups.set(deal.item_key, group);
    }
    for (const group of groups.values()) {
        group.deals.sort((a, b) => (percentOff(b) ?? 0) - (percentOff(a) ?? 0) || a.sale_cents - b.sale_cents);
    }
    return [...groups.values()].sort(
        (a, b) => REASON_ORDER[a.reason] - REASON_ORDER[b.reason] || a.itemName.localeCompare(b.itemName),
    );
}

/** Where a group of deals is found: one branch, one store, or nowhere in particular. */
export interface DealPlace {
    key: string;
    /** The store: "Kroger". */
    storeName: string;
    /** The branch, when the deals were priced at one: "2201 21st Ave S, Nashville". */
    branchLabel: string | null;
    deals: Deal[];
}

export interface PlaceBranch {
    storeName: string;
    label: string;
}

/**
 * Deals grouped by where to buy them: each chosen branch, then each store a
 * price names ("Kroger, 2201 21st Ave S" is Kroger), then reported prices
 * with no store. The places with the most of the list on sale come first.
 * Inside a place: list items, then pins, then usuals, the biggest share off first.
 */
export function dealsByPlace(deals: Deal[], branches: Map<string, PlaceBranch>): DealPlace[] {
    const places = new Map<string, DealPlace>();
    for (const deal of deals) {
        const branch = deal.branch_id ? branches.get(deal.branch_id) : undefined;
        let place: Omit<DealPlace, 'deals'>;
        if (branch && deal.branch_id) {
            place = { key: `branch:${deal.branch_id}`, storeName: branch.storeName, branchLabel: branch.label };
        } else if (deal.store_label) {
            const [storeName, ...rest] = deal.store_label.split(',').map((part) => part.trim());
            const branchLabel = rest.filter(Boolean).join(', ') || null;
            place = { key: `store:${deal.store_label.toLowerCase()}`, storeName: storeName || deal.store_label, branchLabel };
        } else {
            place = { key: 'none', storeName: 'Other stores', branchLabel: null };
        }
        const found = places.get(place.key) ?? { ...place, deals: [] };
        found.deals.push(deal);
        places.set(place.key, found);
    }
    const listCount = (place: DealPlace) => place.deals.filter((d) => d.reason === 'list').length;
    for (const place of places.values()) {
        place.deals.sort(
            (a, b) =>
                REASON_ORDER[a.reason] - REASON_ORDER[b.reason] ||
                (percentOff(b) ?? 0) - (percentOff(a) ?? 0) ||
                a.sale_cents - b.sale_cents,
        );
    }
    return [...places.values()].sort(
        (a, b) =>
            Number(a.key === 'none') - Number(b.key === 'none') ||
            listCount(b) - listCount(a) ||
            b.deals.length - a.deals.length ||
            a.storeName.localeCompare(b.storeName),
    );
}

export interface PricePaid {
    item_key: string;
    store_id: string | null;
    price_cents: number;
    coupon_cents: number | null;
    recorded_at: string;
}

export interface StorePrice {
    storeId: string;
    storeName: string;
    cents: number;
    on: string;
}

/**
 * For each item, the latest price paid at each store (after coupons), cheapest
 * first. Only items bought at two or more stores, since one store says nothing
 * about where it's cheapest.
 */
export function cheapestStores(
    prices: PricePaid[],
    storeNames: Map<string, string>,
    keys: Set<string>,
): Map<string, StorePrice[]> {
    const latest = new Map<string, Map<string, StorePrice>>();
    for (const p of prices) {
        if (!p.store_id || !keys.has(p.item_key) || !storeNames.has(p.store_id)) continue;
        const byStore = latest.get(p.item_key) ?? new Map<string, StorePrice>();
        const seen = byStore.get(p.store_id);
        if (!seen || p.recorded_at > seen.on) {
            byStore.set(p.store_id, {
                storeId: p.store_id,
                storeName: storeNames.get(p.store_id)!,
                cents: Math.max(0, p.price_cents - (p.coupon_cents ?? 0)),
                on: p.recorded_at,
            });
        }
        latest.set(p.item_key, byStore);
    }
    const result = new Map<string, StorePrice[]>();
    for (const [key, byStore] of latest) {
        if (byStore.size < 2) continue;
        result.set(key, [...byStore.values()].sort((a, b) => a.cents - b.cents || b.on.localeCompare(a.on)));
    }
    return result;
}

/** Receipts shout ("BANANAS"); show them the way people write. */
export function tidyName(name: string): string {
    return name === name.toUpperCase() ? name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : name;
}
