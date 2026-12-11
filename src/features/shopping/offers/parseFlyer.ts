/*
  A flyer photo's text, as read on the phone, turned into price lines the
  person checks before anything is saved (offers build, part 3).

  Flyers print prices many ways; this reads the common ones and leaves the
  rest for the person to fix or untick:
    "Bananas 59¢ lb"      59 cents a pound
    "CHICKEN BREAST $1.99/LB"
    "Yogurt 2/$5"  or "2 for $5"   $2.50 each
    "$3.99 ea Cheddar"    a price before the name
  A line that only says what you save ("SAVE $1.00") is not a price.
  Pure, so parseFlyer.test.ts covers it.
*/

export interface FlyerLine {
    product: string;
    priceCents: number;
    unit: string;
}

export interface ParsedFlyer {
    lines: FlyerLine[];
    /** Lines of text read, with or without a price. */
    linesRead: number;
}

const UNITS: Record<string, string> = {
    lb: 'lb',
    lbs: 'lb',
    oz: 'oz',
    ea: 'each',
    each: 'each',
    ct: 'ct',
    pk: 'pack',
    pack: 'pack',
    gal: 'gal',
    kg: 'kg',
    doz: 'dozen',
    dozen: 'dozen',
};

const UNIT_WORD = /(?:\/|\bper\s+|\b)(lbs?|oz|ea|each|ct|pk|pack|gal|kg|doz|dozen)\b\.?/i;
const MULTI = /\b(\d{1,2})\s*(?:\/|for)\s*\$\s?(\d{1,3}(?:\.\d{2})?)\b/i;
const CENTS = /\b(\d{1,2})\s*(?:¢|c(?![a-z]))/i;
const DOLLARS = /\$\s?(\d{1,3}(?:[.,]\d{2})?)|\b(\d{1,3}[.,]\d{2})\b/;
const SAVINGS = /\b(save|savings|off|you save|reg\.?|regular|was)\b/i;
const NOISE = /\b(with card|digital coupon|limit \d+|only|sale|price|club|member|each|per)\b/gi;

function titleCase(text: string): string {
    if (text !== text.toUpperCase()) return text;
    return text.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** The price a line states, in cents, and the text that stated it. */
function priceIn(line: string): { cents: number; match: string } | null {
    const multi = MULTI.exec(line);
    if (multi) {
        const count = Number(multi[1]);
        const total = Math.round(Number(multi[2]) * 100);
        if (count >= 1 && total > 0) return { cents: Math.round(total / count), match: multi[0] };
    }
    const cents = CENTS.exec(line);
    if (cents && Number(cents[1]) > 0) return { cents: Number(cents[1]), match: cents[0] };
    const dollars = DOLLARS.exec(line);
    if (dollars) {
        const value = Number((dollars[1] ?? dollars[2]).replace(',', '.'));
        const asCents = Math.round(value * 100);
        if (asCents > 0) return { cents: asCents, match: dollars[0] };
    }
    return null;
}

/** One line of flyer text as a price line, or null when it isn't one. */
export function readFlyerLine(raw: string): FlyerLine | null {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (line.length < 3) return null;
    const price = priceIn(line);
    if (!price) return null;
    // "SAVE $1.00" or "Reg. $4.99" is a saving or an old price, not the offer
    if (SAVINGS.test(line.slice(0, line.indexOf(price.match) + price.match.length))) return null;

    let rest = line.replace(price.match, ' ');
    const unitMatch = UNIT_WORD.exec(rest);
    const unit = unitMatch ? UNITS[unitMatch[1].toLowerCase()] ?? 'each' : 'each';
    if (unitMatch) rest = rest.replace(unitMatch[0], ' ');

    const product = titleCase(
        rest
            .replace(NOISE, ' ')
            .replace(/[^\p{L}\p{N}&'%,. -]/gu, ' ')
            .replace(/\s+/g, ' ')
            .replace(/^[\s,.-]+|[\s,.-]+$/g, ''),
    );
    if (!/\p{L}.*\p{L}/u.test(product)) return null;
    return { product: product.slice(0, 200), priceCents: price.cents, unit };
}

/** Every price line in the text, each product once (the first price seen for it). */
export function parseFlyer(text: string): ParsedFlyer {
    const raw = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const seen = new Set<string>();
    const lines: FlyerLine[] = [];
    for (const line of raw) {
        const read = readFlyerLine(line);
        if (!read) continue;
        const key = read.product.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        lines.push(read);
    }
    return { lines, linesRead: raw.length };
}
