/*
  Voice quick-add (Dec 4, 2026): turns what someone said ("two pounds of
  chicken, milk and a dozen eggs") into shopping list items with a name and a
  quantity. No database import, so spokenList.test.ts can load it.
*/

export interface SpokenItem {
    name: string;
    /** "2 pounds", "1 dozen", "3"; null when no amount was said. */
    quantity: string | null;
}

const NUMBER_WORDS: Record<string, number> = {
    a: 1,
    an: 1,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    fifteen: 15,
    twenty: 20,
    couple: 2,
    few: 3,
};

/** Units people say, as [one, many]. */
const UNIT_PAIRS: [string, string][] = [
    ['half gallon', 'half gallons'],
    ['pound', 'pounds'],
    ['lb', 'lbs'],
    ['ounce', 'ounces'],
    ['oz', 'oz'],
    ['gallon', 'gallons'],
    ['quart', 'quarts'],
    ['pint', 'pints'],
    ['liter', 'liters'],
    ['litre', 'litres'],
    ['can', 'cans'],
    ['jar', 'jars'],
    ['bottle', 'bottles'],
    ['box', 'boxes'],
    ['bag', 'bags'],
    ['pack', 'packs'],
    ['package', 'packages'],
    ['packet', 'packets'],
    ['carton', 'cartons'],
    ['loaf', 'loaves'],
    ['bunch', 'bunches'],
    ['head', 'heads'],
    ['roll', 'rolls'],
    ['dozen', 'dozen'],
    ['stick', 'sticks'],
    ['bar', 'bars'],
    ['tub', 'tubs'],
    ['container', 'containers'],
    ['case', 'cases'],
    ['kilo', 'kilos'],
    ['gram', 'grams'],
];

/** Every spoken form, longest first so "half gallon" wins over "gallon". */
const UNIT_FORMS: { word: string; pair: [string, string] }[] = UNIT_PAIRS.flatMap((pair) => [...new Set(pair)].map((word) => ({ word, pair })))
    .sort((a, b) => b.word.length - a.word.length);

const LEADING_FILLER =
    /^(?:(?:please|ok(?:ay)?|so|um+|uh+|and|also|then|plus)\s+)*(?:(?:we|i)\s+(?:need|want|are out of|ran out of)\s+|add\s+|get\s+|buy\s+|pick up\s+|grab\s+)?(?:some\s+|more\s+)?/i;
const TRAILING_FILLER = /\s+(?:please|too|as well|to the list|on the list)$/i;
const LEAD_NUMBER =
    /^(?:(\d+(?:\.\d+)?|half)|(?:a\s+)?(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|couple|few))\b\s*(?:of\s+)?/i;

/** One spoken item: "two pounds of ground beef" gives Ground beef, 2 pounds. */
export function readSpokenItem(phrase: string): SpokenItem | null {
    let words = phrase.trim().replace(LEADING_FILLER, '').replace(TRAILING_FILLER, '').trim();
    if (!words) return null;

    let count: number | null = null;
    const lead = LEAD_NUMBER.exec(words);
    if (lead) {
        const raw = (lead[1] ?? lead[2]).toLowerCase();
        count = raw === 'half' ? 0.5 : /^\d/.test(raw) ? Number(raw) : NUMBER_WORDS[raw];
        words = words.slice(lead[0].length);
        if (count === 0.5) words = words.replace(/^an?\s+/i, ''); // "half a gallon"
    }

    let pair: [string, string] | null = null;
    const lower = words.toLowerCase();
    for (const form of UNIT_FORMS) {
        if (lower === form.word) return null; // "a dozen" alone isn't an item
        if (lower.startsWith(`${form.word} `)) {
            pair = form.pair;
            words = words
                .slice(form.word.length)
                .trim()
                .replace(/^of\s+/i, '');
            break;
        }
    }

    const name = words.replace(/\s+/g, ' ').trim();
    if (!name) return null;

    const n = count ?? 1;
    const shown = n === 0.5 ? '½' : String(n);
    let quantity: string | null = null;
    if (pair) quantity = `${shown} ${n > 1 ? pair[1] : pair[0]}`;
    else if (n !== 1) quantity = shown;
    return { name: name.charAt(0).toUpperCase() + name.slice(1), quantity };
}

/**
 * Everything said, split into items at commas, "and", "then", "also" and
 * "plus". Repeats are dropped (the first one counts).
 */
export function readSpokenList(text: string): SpokenItem[] {
    const parts = text
        .replace(/[.;!?]+/g, ',')
        .split(/,|\s+(?:and then|and also|and|then|also|plus)\s+/i)
        .map((p) => p.trim())
        .filter(Boolean);
    const items: SpokenItem[] = [];
    for (const part of parts) {
        const item = readSpokenItem(part);
        if (item && !items.some((i) => sameItem(i.name, item.name))) items.push(item);
    }
    return items;
}

/** The same item, ignoring case and a plural ending: eggs and Egg, tomatoes and tomato. */
export function sameItem(a: string, b: string): boolean {
    const norm = (s: string) =>
        s
            .toLowerCase()
            .trim()
            .replace(/(?<=(?:s|x|z|ch|sh|o))es$/, '')
            .replace(/s$/, '');
    return norm(a) === norm(b);
}
