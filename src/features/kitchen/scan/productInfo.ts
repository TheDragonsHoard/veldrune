/**
 * Turning a scanned barcode and a product database's answer into pantry details.
 * No network or database here, so it's tested on its own (productInfo.test.ts).
 */

/**
 * Digits only, and the same code however the scanner read it: some phones read
 * a 12-digit UPC as a 13-digit EAN with a leading 0, so that 0 is dropped.
 * Returns null for anything that isn't a 6 to 14 digit code.
 */
export function normalizeBarcode(raw: string): string | null {
    let digits = raw.replace(/\D/g, '');
    if (digits.length === 13 && digits.startsWith('0')) digits = digits.slice(1);
    return /^\d{6,14}$/.test(digits) ? digits : null;
}

export interface PackageSize {
    amount: number;
    unit: string;
}

const UNIT_WORDS: Record<string, string> = {
    g: 'g',
    gr: 'g',
    kg: 'kg',
    mg: 'g',
    ml: 'ml',
    cl: 'ml',
    dl: 'ml',
    l: 'l',
    oz: 'oz',
    'fl oz': 'fl oz',
    floz: 'fl oz',
    lb: 'lb',
    lbs: 'lb',
};

/**
 * Reads a package size as product databases write it: "500 g", "16 oz",
 * "1,5 L", "33 cl", "12 x 355 ml" (a 12-pack: twelve of them), "6 eggs".
 * Units come back in the forms the pantry compares (g, kg, ml, l, oz, fl oz, lb,
 * each), so recipes can be checked against them. Null when there's nothing to read.
 */
export function parsePackageSize(text: string | null | undefined): PackageSize | null {
    if (!text) return null;
    const s = text.toLowerCase().replace(/,/g, '.').replace(/\s+/g, ' ').trim();

    // Multipacks count the packs: "12 x 355 ml" is 12
    const pack = s.match(/^(\d+)\s*[x×]\s*\d/);
    if (pack) return { amount: Number(pack[1]), unit: 'each' };

    const m = s.match(/^(\d+(?:\.\d+)?)\s*(fl\.?\s?oz|[a-z]+)?/);
    if (!m) return null;
    const amount = Number(m[1]);
    if (!(amount > 0)) return null;

    const word = (m[2] ?? '').replace('.', '').replace(/\s/g, ' ');
    const unit = UNIT_WORDS[word];
    // A bare number, or a word that isn't a unit ("6 eggs"), is a count
    if (!unit) return { amount, unit: 'each' };

    // Small metric units become the base the pantry uses
    if (word === 'cl') return { amount: amount * 10, unit: 'ml' };
    if (word === 'dl') return { amount: amount * 100, unit: 'ml' };
    if (word === 'mg') return { amount: amount / 1000, unit: 'g' };
    return { amount, unit };
}

/** Open Food Facts' answer, only the fields the app asks for. */
export interface OpenFoodFactsProduct {
    product_name?: string;
    product_name_en?: string;
    brands?: string;
    quantity?: string;
    image_front_small_url?: string;
}

export interface ProductDetails {
    name: string;
    brand: string | null;
    size: PackageSize | null;
    imageUrl: string | null;
}

/** Tidies a database product into what the pantry form needs. */
export function fromOpenFoodFacts(product: OpenFoodFactsProduct): ProductDetails | null {
    const name = (product.product_name_en || product.product_name || '').trim();
    if (!name) return null;
    // "Jif, J.M. Smucker" -> "Jif"
    const brand = (product.brands ?? '').split(',')[0]?.trim() || null;
    const image = product.image_front_small_url ?? null;
    return {
        name: name.slice(0, 120),
        brand: brand ? brand.slice(0, 80) : null,
        size: parsePackageSize(product.quantity),
        imageUrl: image && image.startsWith('https://') ? image : null,
    };
}
