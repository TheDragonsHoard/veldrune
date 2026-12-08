/**
 * Matching a flyer's merchant onto the household's own stores (Dec 7, 2026).
 *
 * Flipp names stores the way the store signs itself ("Walmart Supercenter",
 * "Sprouts Farmers Market", "H-E-B"), while a household types them the way it
 * thinks of them ("Walmart", "Sprouts", "H-E-B"). Comparing the two by a
 * normalized key — lower case, no punctuation, generic words dropped — pairs
 * most of them, and the aliases below cover the names whose words differ.
 *
 * Shared with find-deals (which keeps flyer deals to the stores a household
 * follows) and with the app through
 * src/features/shopping/deals/storeMatch.ts. The rules are pure so they can be
 * tested without a database.
 */

export interface NamedStore {
    id: string;
    name: string;
}

/** Words that say what kind of shop it is, not which shop. */
const GENERIC = new Set([
    'supermarket',
    'supermarkets',
    'supercenter',
    'supercentre',
    'super',
    'center',
    'centre',
    'market',
    'marketplace',
    'stores',
    'store',
    'wholesale',
    'pharmacy',
    'drug',
    'drugs',
    'inc',
    'co',
    'corp',
    'the',
    'and',
    'neighborhood',
    'neighbourhood',
    'farmers',
    'farm',
]);

/** Names whose words don't line up, once the generic ones are gone. */
const ALIASES: Record<string, string> = {
    realcanadiansuperstore: 'superstore',
    superstore: 'superstore',
    wincofoods: 'winco',
    wholefoodsmarket: 'wholefoods',
    fredmeyer: 'fredmeyer',
    samsclub: 'samsclub',
    hebplus: 'heb',
    hebcentralmarket: 'heb',
    hannafordsupermarket: 'hannaford',
    stopandshop: 'stopandshop',
    giantfood: 'giant',
    giantfoodstores: 'giant',
    giantfoods: 'giant',
    dollargeneralmarket: 'dollargeneral',
};

/** The comparable key for a store or a flyer's merchant. */
export function storeKey(name: string): string {
    const key = name
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/['’`]/g, '')
        .replace(/\b(h\.?-?\s?e\.?-?\s?b)\b/g, 'heb')
        .replace(/[^a-z0-9]+/g, ' ')
        .split(' ')
        .filter((word) => word && !GENERIC.has(word))
        .join('');
    const alias = ALIASES[key];
    return alias === undefined ? key : alias;
}

/**
 * The household's store for a flyer's merchant, or null when it has none.
 * A short key is never matched by containment ("Maxi" inside "Maxim's"), and
 * containment needs four letters on the household's side for the same reason.
 */
export function storeForMerchant<T extends NamedStore>(merchant: string, stores: T[]): T | null {
    const wanted = storeKey(merchant);
    if (wanted.length < 3) return null;

    const exact = stores.find((store) => storeKey(store.name) === wanted);
    if (exact) return exact;

    // Containment is the safety net for "Kroger at ..." style names; five
    // letters on both sides keeps "Maxi" out of "Maxim's" and "ALDI" out of
    // "Waldibaum"
    if (wanted.length < 5) return null;
    return (
        stores.find((store) => {
            const key = storeKey(store.name);
            if (key.length < 5) return false;
            return key.includes(wanted) || wanted.includes(key);
        }) ?? null
    );
}

/** Whether a flyer's merchant is one of the store names the household follows. */
export function followsMerchant(merchant: string, storeNames: string[]): boolean {
    return storeForMerchant(
        merchant,
        storeNames.map((name) => ({ id: name, name })),
    ) !== null;
}
