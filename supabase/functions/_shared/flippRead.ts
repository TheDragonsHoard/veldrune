/**
 * Reading Flipp's flyer answers (Dec 7, 2026).
 *
 * Flipp is the flyer aggregator behind most grocery stores' weekly ad pages,
 * and its JSON is undocumented: the shape below was read from live answers for
 * US ZIPs (37203, 90210) and a Canadian postal code, so every reader here is
 * defensive about what it is handed. Kept free of fetch and the database so it
 * can be tested; the calls belong in supabase/functions/flipp-flyers, the way
 * find-deals talks to Kroger. The app reads the same rules through
 * src/features/shopping/deals/flippRead.ts.
 *
 * What a flyer answer looks like (the parts used here):
 *   { flyers: [{ id, merchant, categories: ['All Flyers','Groceries'], … }], coupons: […] }
 * and a flyer's items are a bare array of
 *   { id, flyer_id, name, brand, price: '3.99', cutout_image_url, valid_from, valid_to }
 */

export interface FlippFlyer {
    id: number;
    merchant: string;
    categories: string[];
    validFrom: string | null;
    validTo: string | null;
    merchantLogo: string | null;
    thumbnail: string | null;
}

export interface FlippItem {
    id: number;
    flyerId: number;
    name: string;
    brand: string | null;
    priceCents: number;
    imageUrl: string | null;
    validFrom: string | null;
    validTo: string | null;
}

/** Flipp's own name for the grocery flyers, the ones a shopping list cares about. */
export const GROCERY_CATEGORY = 'Groceries';

const text = (value: unknown): string | null =>
    typeof value === 'string' && value.trim() ? value.trim() : null;

/**
 * The database's own limits (flipp_flyers.merchant and flipp_items' name and
 * brand checks). One long product name would otherwise fail the whole look and
 * leave the household with nothing, so names are cut to fit instead.
 */
const NAME_MAX = 200;
const BRAND_MAX = 80;
const MERCHANT_MAX = 120;

/** Cut to a length without splitting a character, and without a trailing space. */
function clip(value: string, max: number): string {
    const chars = Array.from(value);
    return chars.length <= max ? value : chars.slice(0, max).join('').trimEnd();
}

/** Only an https address passes the database's checks; anything else is left off. */
function https(value: unknown): string | null {
    const url = text(value);
    return url && /^https:\/\//.test(url) ? url : null;
}

const number = (value: unknown): number | null => {
    const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * "3.99" and "$3.99" are 399 cents. A multi-buy ("2/$5", "3 for 5.00") is left
 * uncounted rather than guessed at: a price the app shows has to be one number.
 */
export function priceCents(price: unknown): number | null {
    if (typeof price === 'number') {
        const cents = Math.round(price * 100);
        return Number.isFinite(cents) && cents > 0 ? cents : null;
    }
    const raw = text(price)?.replace(/^\$/, '');
    if (!raw || !/^\d+(?:\.\d{1,2})?$/.test(raw)) return null;
    const cents = Math.round(Number(raw) * 100);
    return Number.isFinite(cents) && cents > 0 ? cents : null;
}

/** Every flyer in an answer, dropping any entry without an id or a store name. */
export function flyersFrom(answer: unknown): FlippFlyer[] {
    const list = (answer as { flyers?: unknown })?.flyers;
    if (!Array.isArray(list)) return [];

    const flyers: FlippFlyer[] = [];
    for (const entry of list) {
        const raw = entry as Record<string, unknown>;
        const id = number(raw.id);
        const merchant = text(raw.merchant);
        if (id === null || !merchant) continue;
        const categories = Array.isArray(raw.categories)
            ? raw.categories.filter((c): c is string => typeof c === 'string')
            : [];
        flyers.push({
            id,
            merchant: clip(merchant, MERCHANT_MAX),
            categories,
            validFrom: text(raw.valid_from),
            validTo: text(raw.valid_to),
            merchantLogo: https(raw.merchant_logo),
            thumbnail: https(raw.thumbnail_url) ?? https(raw.mobile_thumbnail_url),
        });
    }
    return flyers;
}

/**
 * The grocery flyers, every store Flipp found. What a household sees is its own
 * choice in the tab (`flipp_settings.merchants`), never a narrowing here: a
 * household's store rows are the handful it listed (often only the one whose ad
 * it picked), and cutting Flipp's answer down to them would hide every other chain.
 */
export function groceryFlyers(flyers: FlippFlyer[]): FlippFlyer[] {
    return flyers.filter((flyer) =>
        flyer.categories.some((c) => c.toLowerCase() === GROCERY_CATEGORY.toLowerCase()),
    );
}

export interface FlyerWithItems<Item> {
    flyer: FlippFlyer;
    items: Item[];
}

/**
 * One flyer per store. A store can send more than one book (ALDI and Publix each
 * answered twice for 37203): the biggest one wins, then the one that runs latest,
 * then the higher id, so the tab shows one chip per store.
 */
export function onePerMerchant<Item>(entries: FlyerWithItems<Item>[]): FlyerWithItems<Item>[] {
    const best = new Map<string, FlyerWithItems<Item>>();
    for (const entry of entries) {
        const key = entry.flyer.merchant
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '');
        const held = best.get(key);
        if (!held || better(entry, held)) best.set(key, entry);
    }
    return [...best.values()];
}

function better<Item>(candidate: FlyerWithItems<Item>, held: FlyerWithItems<Item>): boolean {
    if (candidate.items.length !== held.items.length) return candidate.items.length > held.items.length;
    const candidateTo = candidate.flyer.validTo ? Date.parse(candidate.flyer.validTo) : 0;
    const heldTo = held.flyer.validTo ? Date.parse(held.flyer.validTo) : 0;
    if (candidateTo !== heldTo) return candidateTo > heldTo;
    return candidate.flyer.id > held.flyer.id;
}

/**
 * One flyer's items: only the ones with a name and an affordable price, each
 * once. A flyer with hundreds of pages' worth of items is capped, since the tab
 * shows a store's flyer a page at a time.
 */
export function itemsFrom(answer: unknown, flyerId: number, limit = 400): FlippItem[] {
    const list = Array.isArray(answer) ? answer : (answer as { items?: unknown })?.items;
    if (!Array.isArray(list)) return [];

    const seen = new Set<number>();
    const items: FlippItem[] = [];
    for (const entry of list) {
        const raw = entry as Record<string, unknown>;
        const id = number(raw.id);
        const name = text(raw.name);
        const brand = text(raw.brand);
        const cents = priceCents(raw.price);
        if (id === null || !name || cents === null || seen.has(id)) continue;
        seen.add(id);
        items.push({
            id,
            flyerId,
            name: clip(name, NAME_MAX),
            brand: brand ? clip(brand, BRAND_MAX) : null,
            priceCents: cents,
            imageUrl: https(raw.cutout_image_url),
            validFrom: text(raw.valid_from),
            validTo: text(raw.valid_to),
        });
        if (items.length >= limit) break;
    }
    return items;
}

/*
  Only Flipp's own thumbnails and item cutouts can be shown: a flyer's page
  images answer 403 to anyone outside the reader, so there is no page-by-page
  view to build. A store's flyer is therefore its thumbnail, its dates and the
  priced items cut out of it.
*/
