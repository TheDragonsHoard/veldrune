/*
  How find-deals reads what stores send back: which results are the item we're
  watching, which are on sale, and which sale is best. No Deno-only APIs, so
  Vitest runs the tests beside it (dealsMatch.test.ts).
*/

export interface FoundDeal {
    productName: string;
    brand: string | null;
    size: string | null;
    saleCents: number;
    regularCents: number | null;
    storeLabel: string | null;
    seenOn: string | null;
    link: string | null;
}

/** Simple singular form, like the database's ingredient_key(): berries → berry, eggs → egg. */
function singular(word: string): string {
    if (/[a-z]{2}ies$/.test(word)) return word.replace(/ies$/, 'y');
    if (/(ss|x|ch|sh|o)es$/.test(word)) return word.replace(/es$/, '');
    if (/[a-z]{2}[^s]s$/.test(word)) return word.replace(/s$/, '');
    return word;
}

function words(text: string): string[] {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9%]+/g, ' ')
        .split(' ')
        .filter((w) => w.length >= 2)
        .map(singular);
}

/**
 * Words that say how much rather than what: "2 cups milk" is a search for milk,
 * so a product name isn't matched just because it also says cups (a box of
 * peanut butter cups is not milk).
 */
const HOW_MUCH = new Set([
    'the', 'and', 'for', 'with', 'pack', 'count', 'large', 'small',
    'cup', 'cups', 'tbsp', 'tablespoon', 'tablespoons', 'tsp', 'teaspoon', 'teaspoons',
    'ounce', 'ounces', 'pound', 'pounds', 'gram', 'grams', 'kilogram', 'kilograms', 'liter', 'liters',
    'quart', 'quarts', 'gallon', 'gallons', 'pint', 'pints', 'can', 'cans', 'jar', 'jars',
    'box', 'boxes', 'bag', 'bags', 'bottle', 'bottles', 'stick', 'sticks', 'clove', 'cloves',
    'slice', 'slices', 'piece', 'pieces', 'pinch', 'dash', 'head', 'bunch', 'sprig', 'sprigs',
]);

/** The words worth searching for: "2 cups milk" → "milk", "2 lb ground beef (80/20)" → "ground beef". */
export function searchTerm(itemName: string): string | null {
    const kept = itemName
        .toLowerCase()
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[^a-z\s]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !HOW_MUCH.has(w));
    const term = kept.join(' ').trim();
    // Kroger needs at least three letters
    return term.length >= 3 ? term : null;
}

/**
 * Words that come after the thing itself: "Toilet Paper 6 Mega XL Rolls" is paper,
 * and "Fresh Garlic Bulb" is garlic. They say how much or what shape, not what.
 */
const AFTER_THE_THING = new Set([
    ...HOW_MUCH,
    'ct', 'pk', 'ea', 'each', 'dozen', 'lb', 'lbs', 'oz', 'fl', 'ml', 'kg', 'gal', 'qt', 'pt',
    'package', 'packages', 'carton', 'cartons', 'tub', 'tubs', 'tray', 'trays', 'pouch', 'pouches',
    'sleeve', 'sleeves', 'container', 'containers', 'roll', 'loaf', 'loaves', 'bulb', 'bulbs',
    'brick', 'bricks', 'block', 'blocks', 'sliced', 'shredded', 'shred', 'shreds', 'crumbled', 'grated',
    'xl', 'xxl', 'mega', 'jumbo', 'mini', 'super', 'ultra', 'big', 'family', 'value', 'size', 'bonus',
]);

/** The product's own head noun: the last word left once amounts and packaging are set aside. */
function headWord(productName: string): string | null {
    const kept = words(productName).filter((w) => !AFTER_THE_THING.has(w) && !/^\d+[a-z]{0,3}%?$/.test(w));
    return kept.at(-1) ?? null;
}

/**
 * Forms a food comes in: a banana smoothie or a chocolate banana drink is made
 * from bananas rather than being one, so a name carrying one of these (unless the
 * watched item itself is that form) is a different product.
 */
const OTHER_FORMS = new Set([
    'smoothie', 'shake', 'drink', 'beverage', 'juice', 'soda', 'tea', 'candy', 'bar', 'protein', 'plus',
    'fortified', 'enriched', 'supplement', 'supplements', 'energy', 'hydration', 'electrolyte', 'nectar',
    'latte', 'mocha', 'espresso', 'cappuccino', 'chai', 'kombucha', 'lemonade', 'cocktail', 'mocktail',
    'sparkling',
    'cookie', 'cake', 'muffin', 'bread', 'cereal', 'granola', 'yogurt', 'ice', 'cream', 'sauce',
    'soup', 'syrup', 'jam', 'jelly', 'preserve', 'snack', 'chip', 'cracker', 'pie', 'pudding',
    'dressing', 'marinade', 'seasoning', 'mix', 'powder', 'meal', 'entree', 'salad', 'stew',
    'sandwich', 'pizza', 'taco', 'burrito', 'casserole', 'machine', 'maker', 'bowl', 'kit',
]);

/**
 * The product is the watched item: every word of the item appears in its name, the
 * name's own head noun is one of those words, and it isn't a different form of it.
 * So "Bananas" matches "Dole Bananas" but not "Strawberry Banana Smoothie", "Dutch
 * Chocolate Banana" or "Banana Bread", which are other products that mention it.
 */
export function matchesItem(itemName: string, productName: string): boolean {
    const wanted = words(searchTerm(itemName) ?? '');
    if (wanted.length === 0) return false;
    const have = words(productName);
    if (!wanted.every((w) => new Set(have).has(w))) return false;
    const head = headWord(productName);
    if (head === null || !wanted.includes(head)) return false;
    const wantedSet = new Set(wanted);
    return !have.some((w) => OTHER_FORMS.has(w) && !wantedSet.has(w));
}

export function toCents(dollars: unknown): number | null {
    const n = typeof dollars === 'number' ? dollars : Number(dollars);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

/** Biggest share off first, then the lowest price. */
export function bestDeal(deals: FoundDeal[]): FoundDeal | null {
    const off = (d: FoundDeal) => (d.regularCents ? (d.regularCents - d.saleCents) / d.regularCents : 0);
    return [...deals].sort((a, b) => off(b) - off(a) || a.saleCents - b.saleCents)[0] ?? null;
}

// ---------- Kroger (developer.kroger.com, Products API) ----------

export interface KrogerProduct {
    productId?: string;
    upc?: string;
    brand?: string;
    description?: string;
    items?: {
        size?: string;
        price?: { regular?: number; promo?: number };
        /** Present only when the request named a store (filter.locationId). */
        inventory?: { stockLevel?: string };
    }[];
}

/** One priced item from a store's flyer (flipp_items). */
export interface FlyerItem {
    name: string;
    brand?: string | null;
    priceCents: number;
    /** The store the flyer belongs to ("Food Lion"). */
    merchant: string;
    /** The flyer's last day, as a date. */
    validTo?: string | null;
}

/**
 * What the stores' own flyers have the watched item for: the cheapest flyer
 * price at each store, matched with the same rule as Kroger (the watched item
 * must be the product's own head noun, so a banana smoothie is not bananas).
 * Flipp's flyers are the only priced source most chains offer for free
 * (flipp_deals_phase76).
 */
export function flippDeals(itemName: string, items: FlyerItem[]): FoundDeal[] {
    const best = new Map<string, FoundDeal>();
    for (const item of items) {
        if (!Number.isFinite(item.priceCents) || item.priceCents <= 0) continue;
        if (!item.name || !matchesItem(itemName, item.name)) continue;
        const deal: FoundDeal = {
            productName: item.name.trim().slice(0, 200),
            brand: item.brand?.trim().slice(0, 80) || null,
            size: null,
            saleCents: Math.round(item.priceCents),
            regularCents: null,
            storeLabel: item.merchant.trim().slice(0, 120) || null,
            seenOn: item.validTo ? item.validTo.slice(0, 10) : null,
            link: null,
        };
        const kept = best.get(deal.storeLabel ?? '');
        if (!kept || deal.saleCents < kept.saleCents) best.set(deal.storeLabel ?? '', deal);
    }
    return [...best.values()];
}

/** Kroger's per-store stock level for a product. */
export type StockLevel = 'high' | 'low' | 'out';

/**
 * What the store says it has, or null when Kroger didn't say. Kroger sends
 * HIGH, LOW or TEMPORARILY_OUT_OF_STOCK; anything else is treated as unknown
 * rather than guessed, so the list never claims stock it wasn't told about.
 */
export function krogerStock(product: KrogerProduct): StockLevel | null {
    const raw = product.items?.[0]?.inventory?.stockLevel;
    if (raw === 'HIGH') return 'high';
    if (raw === 'LOW') return 'low';
    if (raw === 'TEMPORARILY_OUT_OF_STOCK' || raw === 'OUT_OF_STOCK') return 'out';
    return null;
}

/** A Kroger result that's the watched item and on sale at the chosen store, or null. */
export function krogerDeal(itemName: string, product: KrogerProduct, storeLabel: string | null): FoundDeal | null {
    const name = product.description?.trim();
    if (!name || !matchesItem(itemName, name)) return null;
    const first = product.items?.[0];
    const regular = toCents(first?.price?.regular);
    const promo = toCents(first?.price?.promo);
    // Kroger sends promo 0 when there's no sale
    if (!promo || !regular || promo >= regular) return null;
    return {
        productName: name,
        brand: product.brand?.trim() || null,
        size: first?.size?.trim() || null,
        saleCents: promo,
        regularCents: regular,
        storeLabel,
        seenOn: null,
        link: `https://www.kroger.com/search?query=${encodeURIComponent(name)}`,
    };
}

// ---------- Open Prices (prices.openfoodfacts.org) ----------

export interface OpenPrice {
    price?: number;
    price_is_discounted?: boolean;
    price_without_discount?: number | null;
    currency?: string;
    date?: string;
    product_code?: string;
    product?: { product_name?: string | null; brands?: string | null; quantity?: string | null } | null;
    location?: { osm_name?: string | null; osm_address_city?: string | null; website_url?: string | null } | null;
}

/** A sale someone reported in the last 30 days, in dollars, or null. */
export function openPricesDeal(itemName: string, prices: OpenPrice[], today: string): FoundDeal | null {
    const since = new Date(`${today}T00:00:00Z`);
    since.setUTCDate(since.getUTCDate() - 30);
    const cutoff = since.toISOString().slice(0, 10);
    const deals = prices
        .filter((p) => p.currency === 'USD' && p.price_is_discounted && p.date && p.date >= cutoff)
        .map((p): FoundDeal | null => {
            const sale = toCents(p.price);
            if (!sale) return null;
            const where = p.location?.osm_name ?? (p.location?.website_url ? new URL(p.location.website_url).hostname.replace(/^www\./, '') : null);
            return {
                productName: p.product?.product_name?.trim() || itemName,
                brand: p.product?.brands?.trim() || null,
                size: p.product?.quantity?.trim() || null,
                saleCents: sale,
                regularCents: toCents(p.price_without_discount),
                storeLabel: [where, p.location?.osm_address_city].filter(Boolean).join(', ') || null,
                seenOn: p.date ?? null,
                link: p.product_code ? `https://prices.openfoodfacts.org/products/${encodeURIComponent(p.product_code)}` : null,
            };
        })
        .filter((d): d is FoundDeal => d !== null);
    return bestDeal(deals);
}
