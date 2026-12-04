/*
  The weekly ad: what's on sale at the household's Kroger, for browsing on
  Shopping > Weekly ad (weekly_ad_phase44.sql). Kroger's free Products API has
  no circular, so find-deals searches each kind of grocery below at the chosen
  store and keeps every product with a sale price. No Deno-only APIs, so
  Vitest runs the tests beside it (weeklyAd.test.ts).
*/
import { toCents, type KrogerProduct } from './dealsMatch.ts';

/** The departments, in the order the tab shows them. */
export const AD_DEPARTMENTS = [
    'Produce',
    'Meat & Seafood',
    'Deli',
    'Dairy & Eggs',
    'Bakery',
    'Pantry',
    'Snacks',
    'Drinks',
    'Frozen',
    'Household',
    'Personal care',
    'Baby',
    'Pets',
] as const;
export type AdDepartment = (typeof AD_DEPARTMENTS)[number];

/** What's searched at the store, about 90 kinds of groceries, each with its department. */
export const AD_SEARCHES: { term: string; department: AdDepartment }[] = [
    ...['apples', 'bananas', 'berries', 'grapes', 'oranges', 'avocados', 'tomatoes', 'potatoes', 'onions', 'lettuce', 'salad kit', 'peppers', 'broccoli', 'carrots', 'mushrooms'].map(
        (term) => ({ term, department: 'Produce' as const }),
    ),
    ...['chicken breast', 'chicken thighs', 'ground beef', 'steak', 'roast', 'pork chops', 'bacon', 'sausage', 'ground turkey', 'shrimp', 'salmon', 'fish fillets'].map((term) => ({
        term,
        department: 'Meat & Seafood' as const,
    })),
    ...['lunch meat', 'hot dogs', 'deli cheese', 'rotisserie chicken'].map((term) => ({ term, department: 'Deli' as const })),
    ...['milk', 'eggs', 'butter', 'shredded cheese', 'sliced cheese', 'yogurt', 'sour cream', 'cream cheese', 'coffee creamer'].map((term) => ({
        term,
        department: 'Dairy & Eggs' as const,
    })),
    ...['bread', 'buns', 'tortillas', 'bagels', 'muffins'].map((term) => ({ term, department: 'Bakery' as const })),
    ...[
        'cereal',
        'oatmeal',
        'pasta',
        'pasta sauce',
        'rice',
        'canned beans',
        'canned vegetables',
        'soup',
        'broth',
        'peanut butter',
        'flour',
        'sugar',
        'cooking oil',
        'spices',
        'ketchup',
        'salad dressing',
        'mac and cheese',
    ].map((term) => ({ term, department: 'Pantry' as const })),
    ...['chips', 'crackers', 'cookies', 'granola bars', 'nuts', 'popcorn', 'candy'].map((term) => ({ term, department: 'Snacks' as const })),
    ...['coffee', 'tea', 'juice', 'soda', 'sparkling water', 'bottled water', 'sports drink'].map((term) => ({ term, department: 'Drinks' as const })),
    ...['frozen pizza', 'frozen vegetables', 'frozen meals', 'ice cream', 'frozen breakfast', 'frozen chicken', 'frozen fruit'].map((term) => ({
        term,
        department: 'Frozen' as const,
    })),
    ...['paper towels', 'toilet paper', 'trash bags', 'laundry detergent', 'dish soap', 'cleaning wipes', 'aluminum foil'].map((term) => ({
        term,
        department: 'Household' as const,
    })),
    ...['shampoo', 'toothpaste', 'body wash', 'deodorant', 'pain reliever'].map((term) => ({ term, department: 'Personal care' as const })),
    ...['diapers', 'baby wipes', 'baby food'].map((term) => ({ term, department: 'Baby' as const })),
    ...['dog food', 'cat food', 'cat litter', 'dog treats'].map((term) => ({ term, department: 'Pets' as const })),
];

/** Kroger's own category words, when they say clearly where a product belongs. */
const CATEGORY_WORDS: [RegExp, AdDepartment][] = [
    [/produce/, 'Produce'],
    [/meat|seafood/, 'Meat & Seafood'],
    [/deli/, 'Deli'],
    [/dairy|eggs?\b/, 'Dairy & Eggs'],
    [/bakery|bread/, 'Bakery'],
    [/frozen/, 'Frozen'],
    [/beverage|coffee|tea\b|juice|water/, 'Drinks'],
    [/snack|candy|cookie|cracker/, 'Snacks'],
    [/baby/, 'Baby'],
    [/\bpet/, 'Pets'],
    [/clean|paper|laundry|household|kitchen/, 'Household'],
    [/personal|health|beauty|hair|oral|bath|skin/, 'Personal care'],
    [/canned|pasta|grain|breakfast|baking|condiment|sauce|international|spice|soup/, 'Pantry'],
];

/** The department for a product: Kroger's first clear category, or the search it came from. */
export function adDepartment(categories: string[] | undefined, searched: AdDepartment): AdDepartment {
    for (const category of categories ?? []) {
        const lower = category.toLowerCase();
        const hit = CATEGORY_WORDS.find(([pattern]) => pattern.test(lower));
        if (hit) return hit[1];
    }
    return searched;
}

export interface AdProduct extends KrogerProduct {
    categories?: string[];
    images?: { perspective?: string; featured?: boolean; sizes?: { size?: string; url?: string }[] }[];
}

export interface AdItem {
    productId: string;
    department: AdDepartment;
    name: string;
    brand: string | null;
    size: string | null;
    saleCents: number;
    regularCents: number;
    imageUrl: string | null;
    link: string;
}

const IMAGE_SIZES = ['medium', 'small', 'large', 'thumbnail'];

/** The product's main photo at a modest size, https only. */
export function adImage(product: AdProduct): string | null {
    const images = product.images ?? [];
    const main = images.find((i) => i.featured) ?? images.find((i) => i.perspective === 'front') ?? images[0];
    if (!main?.sizes?.length) return null;
    for (const size of IMAGE_SIZES) {
        const url = main.sizes.find((s) => s.size === size)?.url;
        if (url?.startsWith('https://')) return url;
    }
    return null;
}

/** A product on sale at the store, or null (Kroger sends promo 0 when there's no sale). */
export function adItem(product: AdProduct, searched: AdDepartment): AdItem | null {
    const name = product.description?.trim();
    if (!name || !product.productId) return null;
    const first = product.items?.[0];
    const regular = toCents(first?.price?.regular);
    const sale = toCents(first?.price?.promo);
    if (!sale || !regular || sale >= regular) return null;
    return {
        productId: product.productId,
        department: adDepartment(product.categories, searched),
        name: name.slice(0, 200),
        brand: product.brand?.trim().slice(0, 80) || null,
        size: first?.size?.trim().slice(0, 40) || null,
        saleCents: sale,
        regularCents: regular,
        imageUrl: adImage(product),
        link: `https://www.kroger.com/search?query=${encodeURIComponent(name)}`,
    };
}

/** At most this many items are kept for a store. */
export const AD_MAX_ITEMS = 1500;

/** Every search's sale items as one list: each product once (its first search), biggest share off first. */
export function mergeAd(found: { department: AdDepartment; products: AdProduct[] }[]): AdItem[] {
    const byId = new Map<string, AdItem>();
    for (const { department, products } of found) {
        for (const product of products) {
            const item = adItem(product, department);
            if (item && !byId.has(item.productId)) byId.set(item.productId, item);
        }
    }
    const off = (i: AdItem) => (i.regularCents - i.saleCents) / i.regularCents;
    return [...byId.values()].sort((a, b) => off(b) - off(a) || a.name.localeCompare(b.name)).slice(0, AD_MAX_ITEMS);
}
