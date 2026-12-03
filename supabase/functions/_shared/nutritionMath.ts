/**
 * Nutrition for recipes (nutrition_phase43.sql): reading amounts, turning
 * them into grams, matching ingredients to foods, adding up, and % Daily
 * Value. Shared by the app and the nutrition-lookup Edge Function, so it
 * stays free of Deno-only and database code; Vitest tests it.
 *
 * Foods carry values per 100 g (from USDA FoodData Central) and how many
 * grams a cup, a piece and so on weigh, which is what lets "2 cups flour"
 * and "3 cloves garlic" be counted.
 */

export const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fiber', 'sugar', 'fat', 'satFat', 'sodium', 'potassium'] as const;
export type Nutrient = (typeof NUTRIENTS)[number];
export type Nutrition = Record<Nutrient, number>;

export const NUTRIENT_LABELS: Record<Nutrient, string> = {
    kcal: 'Calories',
    protein: 'Protein',
    carbs: 'Carbohydrates',
    fiber: 'Fiber',
    sugar: 'Sugars',
    fat: 'Fat',
    satFat: 'Saturated fat',
    sodium: 'Sodium',
    potassium: 'Potassium',
};

export const NUTRIENT_UNITS: Record<Nutrient, string> = {
    kcal: '',
    protein: 'g',
    carbs: 'g',
    fiber: 'g',
    sugar: 'g',
    fat: 'g',
    satFat: 'g',
    sodium: 'mg',
    potassium: 'mg',
};

/**
 * FDA Daily Values for adults and children 4 and over (the 2,000-calorie
 * reference used on food labels). Total sugars have none; only added sugars do.
 */
export const DAILY_VALUES: Partial<Record<Nutrient, number>> = {
    kcal: 2000,
    protein: 50,
    carbs: 275,
    fiber: 28,
    fat: 78,
    satFat: 20,
    sodium: 2300,
    potassium: 4700,
};

export function percentDV(nutrient: Nutrient, amount: number): number | null {
    const dv = DAILY_VALUES[nutrient];
    return dv ? Math.round((amount / dv) * 100) : null;
}

export function emptyNutrition(): Nutrition {
    return { kcal: 0, protein: 0, carbs: 0, fiber: 0, sugar: 0, fat: 0, satFat: 0, sodium: 0, potassium: 0 };
}

export function addNutrition(a: Nutrition, b: Nutrition, times = 1): Nutrition {
    const out = emptyNutrition();
    for (const n of NUTRIENTS) out[n] = a[n] + b[n] * times;
    return out;
}

export function scaleNutrition(a: Nutrition, factor: number): Nutrition {
    const out = emptyNutrition();
    for (const n of NUTRIENTS) out[n] = a[n] * factor;
    return out;
}

/** "520", "12 g", "1,850 mg": rounded the way labels round. */
export function formatAmount(nutrient: Nutrient, amount: number): string {
    const unit = NUTRIENT_UNITS[nutrient];
    const rounded = nutrient === 'kcal' || nutrient === 'sodium' || nutrient === 'potassium' ? Math.round(amount / (amount >= 50 ? 10 : 5)) * (amount >= 50 ? 10 : 5) : amount < 1 ? Math.round(amount * 10) / 10 : Math.round(amount);
    return `${rounded.toLocaleString('en-US')}${unit ? ` ${unit}` : ''}`;
}

// ---------- Foods ----------

/** Grams per unit. cup also gives tbsp (1/16) and tsp (1/48); each is one piece. */
export type Grams = Partial<Record<'cup' | 'each' | 'clove' | 'slice' | 'stick' | 'can' | 'stalk' | 'head' | 'bunch' | 'sprig' | 'leaf' | 'ear' | 'packet' | 'jar' | 'inch', number>>;

export interface Food {
    key: string;
    label: string;
    per100: Nutrition;
    grams: Grams;
}

/** A food from its values per 100 g, in NUTRIENTS order. */
export function food(key: string, label: string, v: [number, number, number, number, number, number, number, number, number], grams: Grams = {}): Food {
    const per100 = emptyNutrition();
    NUTRIENTS.forEach((n, i) => (per100[n] = v[i]));
    return { key, label, per100, grams };
}

/** A built-in food with the names it goes by. Longer names win: "peanut butter" over "butter". */
export interface NamedFood extends Food {
    names: string[];
}

/** The ingredient name as a lookup key: lowercased, spaces tidied. */
export function nameKey(name: string): string {
    return name.toLowerCase().replace(/\s+/g, ' ').trim();
}

function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Whole-word, with an optional plural: "egg" matches "2 large eggs" but not "eggplant". */
const PATTERNS = new Map<string, RegExp>();

function mentions(text: string, phrase: string): boolean {
    let re = PATTERNS.get(phrase);
    if (!re) {
        re = new RegExp(`(^|[^a-z])${escapeRegExp(phrase)}(s|es)?($|[^a-z])`);
        PATTERNS.set(phrase, re);
    }
    // Most names aren't in the text at all: skip the pattern for those
    return text.includes(phrase) && re.test(text);
}

/** The built-in food for an ingredient name: the one whose matching name is longest. */
export function matchFood(name: string, foods: NamedFood[]): NamedFood | null {
    const text = nameKey(name);
    let best: NamedFood | null = null;
    let bestLength = 0;
    for (const f of foods) {
        for (const n of f.names) {
            if (n.length > bestLength && mentions(text, n)) {
                best = f;
                bestLength = n.length;
            }
        }
    }
    return best;
}

// ---------- Amounts ----------

const FRACTIONS: Record<string, number> = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };

/** The leading number: "1 1/2", "1½", "3/4", "2.5", "2-3" (takes the larger, like the pantry does). */
export function leadingNumber(text: string): { value: number; rest: string } | null {
    const t = text.trim();
    const patterns: [RegExp, (m: RegExpExecArray) => number][] = [
        [/^(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)/, (m) => Number(m[2])],
        [/^(\d+)\s*([½⅓⅔¼¾⅛⅜⅝⅞])/, (m) => Number(m[1]) + FRACTIONS[m[2]]],
        [/^([½⅓⅔¼¾⅛⅜⅝⅞])/, (m) => FRACTIONS[m[1]]],
        [/^(\d+)\s+(\d+)\/(\d+)/, (m) => Number(m[1]) + Number(m[2]) / Number(m[3])],
        [/^(\d+)\/(\d+)/, (m) => Number(m[1]) / Number(m[2])],
        [/^(\d+(?:\.\d+)?)/, (m) => Number(m[1])],
        [/^(a|an|one)\b/i, () => 1],
    ];
    for (const [re, value] of patterns) {
        const m = re.exec(t);
        if (m) return { value: value(m), rest: t.slice(m[0].length).trim() };
    }
    return null;
}

const WEIGHT_UNITS: Record<string, number> = {
    g: 1, gram: 1, grams: 1, kg: 1000, kilogram: 1000, kilograms: 1000,
    oz: 28.35, ounce: 28.35, ounces: 28.35, lb: 453.6, lbs: 453.6, pound: 453.6, pounds: 453.6,
};

/** Volume units as a fraction of a US cup. */
const VOLUME_UNITS: Record<string, number> = {
    cup: 1, cups: 1, c: 1,
    tbsp: 1 / 16, tbs: 1 / 16, tablespoon: 1 / 16, tablespoons: 1 / 16, t: 1 / 16,
    tsp: 1 / 48, teaspoon: 1 / 48, teaspoons: 1 / 48,
    ml: 1 / 236.6, milliliter: 1 / 236.6, milliliters: 1 / 236.6, l: 1000 / 236.6, liter: 1000 / 236.6, liters: 1000 / 236.6,
    'fl oz': 1 / 8, pint: 2, pints: 2, pt: 2, quart: 4, quarts: 4, qt: 4, gallon: 16, gallons: 16,
    pinch: 1 / 768, dash: 1 / 384,
};

const NAMED_UNITS: Record<string, keyof Grams> = {
    clove: 'clove', cloves: 'clove', slice: 'slice', slices: 'slice', stick: 'stick', sticks: 'stick',
    can: 'can', cans: 'can', tin: 'can', stalk: 'stalk', stalks: 'stalk', rib: 'stalk', ribs: 'stalk',
    head: 'head', heads: 'head', bunch: 'bunch', bunches: 'bunch', sprig: 'sprig', sprigs: 'sprig',
    leaf: 'leaf', leaves: 'leaf', ear: 'ear', ears: 'ear', packet: 'packet', packets: 'packet', package: 'packet', pkg: 'packet', envelope: 'packet',
    jar: 'jar', jars: 'jar', inch: 'inch', inches: 'inch', '"': 'inch',
    piece: 'each', pieces: 'each', whole: 'each', large: 'each', medium: 'each', small: 'each', fillet: 'each', fillets: 'each',
    breast: 'each', breasts: 'each', thigh: 'each', thighs: 'each',
};

export type AmountResult = { grams: number } | { problem: 'no amount' | 'unknown unit' };

/**
 * Grams for an amount of a food: "2 cups", "1 lb", "3 cloves", "6" (pieces),
 * "1 (14.5 oz) can" (the size in brackets wins). Amounts like "to taste"
 * can't be counted.
 */
export function gramsOf(quantity: string, f: Pick<Food, 'grams'>): AmountResult {
    let text = quantity.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!text) return { problem: 'no amount' };
    const lead = leadingNumber(text);
    if (!lead) {
        // "pinch", "dash" with no number
        const unit = text.split(' ')[0];
        if (VOLUME_UNITS[unit] && f.grams.cup) return { grams: VOLUME_UNITS[unit] * f.grams.cup };
        return { problem: 'no amount' };
    }
    const count = lead.value;
    text = lead.rest;

    // "1 (14.5 oz) can": the bracketed size is per piece
    const bracket = /^\(([^)]*)\)\s*/.exec(text);
    if (bracket) {
        const inner = leadingNumber(bracket[1]);
        const innerUnit = inner?.rest.replace(/\.$/, '').trim() ?? '';
        if (inner && WEIGHT_UNITS[innerUnit]) return { grams: count * inner.value * WEIGHT_UNITS[innerUnit] };
        if (inner && VOLUME_UNITS[innerUnit] && f.grams.cup) return { grams: count * inner.value * VOLUME_UNITS[innerUnit] * f.grams.cup };
        text = text.slice(bracket[0].length);
    }

    const words = text.replace(/\./g, '').split(' ').filter(Boolean);
    const two = words.slice(0, 2).join(' ');
    const one = words[0] ?? '';
    if (VOLUME_UNITS[two] !== undefined) return f.grams.cup ? { grams: count * VOLUME_UNITS[two] * f.grams.cup } : { problem: 'unknown unit' };
    if (WEIGHT_UNITS[one] !== undefined) return { grams: count * WEIGHT_UNITS[one] };
    if (VOLUME_UNITS[one] !== undefined) {
        // Lowercased, so a lone "t" counts as a tablespoon (the capital T)
        return f.grams.cup ? { grams: count * VOLUME_UNITS[one] * f.grams.cup } : { problem: 'unknown unit' };
    }
    const named = NAMED_UNITS[one];
    if (named) {
        const g = f.grams[named];
        return g ? { grams: count * g } : { problem: 'unknown unit' };
    }
    // A bare number counts pieces: "6", "2 eggs" (the amount written into the name)
    return f.grams.each ? { grams: count * f.grams.each } : { problem: 'unknown unit' };
}

// ---------- Recipes ----------

export interface IngredientNutrition {
    name: string;
    quantity: string;
    food: Food | null;
    source: 'builtin' | 'usda' | null;
    grams: number | null;
    /** Why it wasn't counted: nothing matched, the amount can't be read, or the household chose to leave it out (or USDA had nothing). */
    problem: 'not found' | 'no amount' | 'unknown unit' | 'left out' | null;
    nutrition: Nutrition | null;
}

export interface RecipeNutrition {
    total: Nutrition;
    /** Per serving when the recipe says how many it serves; otherwise the whole recipe. */
    perServing: Nutrition;
    servings: number | null;
    ingredients: IngredientNutrition[];
    counted: number;
}

/** Water and the like: counted as nothing rather than as missing. */
const NOTHING = /^((ice|hot|cold|warm|boiling|lukewarm|filtered|tap|very hot|room temperature)\s+)?water\b(?!\s*chestnut)|^(ice|ice cubes|crushed ice)$|^(cooking|nonstick|non-stick) spray\b/;

/**
 * Adds up a recipe. The household's own USDA matches (by exact ingredient
 * name) come first, then the built-in table. A name the household matched to
 * nothing is left out.
 */
export function recipeNutrition(
    ingredients: { name: string; quantity: string | null }[],
    servings: number | null,
    builtin: NamedFood[],
    household: Map<string, Food | null>,
): RecipeNutrition {
    let total = emptyNutrition();
    let counted = 0;
    const rows: IngredientNutrition[] = ingredients.map((ing) => {
        const quantity = ing.quantity ?? '';
        const key = nameKey(ing.name);
        const base = { name: ing.name, quantity };
        if (NOTHING.test(key)) {
            counted += 1;
            return { ...base, food: null, source: null, grams: 0, problem: null, nutrition: emptyNutrition() };
        }
        if (household.has(key) && household.get(key) === null) {
            return { ...base, food: null, source: 'usda', grams: null, problem: 'left out', nutrition: null };
        }
        const own = household.get(key);
        const f: Food | null = own ?? matchFood(ing.name, builtin);
        const source = own ? 'usda' : f ? 'builtin' : null;
        if (!f) return { ...base, food: null, source, grams: null, problem: 'not found', nutrition: null };
        // The amount may be written into the name ("2 cups flour") when the quantity is empty
        const amount = gramsOf(quantity || ing.name, f);
        if ('problem' in amount) return { ...base, food: f, source, grams: null, problem: amount.problem, nutrition: null };
        const n = scaleNutrition(f.per100, amount.grams / 100);
        total = addNutrition(total, n);
        counted += 1;
        return { ...base, food: f, source, grams: amount.grams, problem: null, nutrition: n };
    });
    const perServing = servings && servings > 0 ? scaleNutrition(total, 1 / servings) : total;
    return { total, perServing, servings: servings && servings > 0 ? servings : null, ingredients: rows, counted };
}

// ---------- USDA FoodData Central ----------

/** FDC nutrient numbers for each of ours. Energy comes as kcal (208) or, in Foundation foods, Atwater (957/958). */
const FDC_NUMBERS: Record<Nutrient, string[]> = {
    kcal: ['208', '957', '958'],
    protein: ['203'],
    carbs: ['205'],
    fiber: ['291'],
    sugar: ['269', '269.3'],
    fat: ['204'],
    satFat: ['606'],
    sodium: ['307'],
    potassium: ['306'],
};

interface FdcNutrient {
    nutrientNumber?: string;
    number?: string;
    value?: number;
    amount?: number;
    nutrient?: { number?: string };
}

interface FdcPortion {
    gramWeight?: number;
    amount?: number;
    modifier?: string;
    portionDescription?: string;
    measureUnit?: { name?: string; abbreviation?: string };
}

export interface FdcFood {
    fdcId: number;
    description: string;
    dataType?: string;
    foodNutrients?: FdcNutrient[];
    foodPortions?: FdcPortion[];
}

/** Values per 100 g from an FDC food (search result or details). */
export function fdcNutrition(f: FdcFood): Nutrition {
    const out = emptyNutrition();
    for (const n of NUTRIENTS) {
        for (const number of FDC_NUMBERS[n]) {
            const hit = (f.foodNutrients ?? []).find((x) => (x.nutrientNumber ?? x.number ?? x.nutrient?.number) === number);
            const value = hit?.value ?? hit?.amount;
            if (typeof value === 'number') {
                out[n] = value;
                break;
            }
        }
    }
    return out;
}

/** Grams per cup and per piece from an FDC food's portions. */
export function fdcGrams(f: FdcFood): Grams {
    const grams: Grams = {};
    for (const p of f.foodPortions ?? []) {
        if (!p.gramWeight) continue;
        const amount = p.amount && p.amount > 0 ? p.amount : 1;
        const label = `${p.measureUnit?.name ?? ''} ${p.modifier ?? ''} ${p.portionDescription ?? ''}`.toLowerCase();
        const per = p.gramWeight / amount;
        if (/\bcup\b/.test(label)) grams.cup ??= per;
        else if (/\btbsp\b|tablespoon/.test(label)) grams.cup ??= per * 16;
        else if (/\btsp\b|teaspoon/.test(label)) grams.cup ??= per * 48;
        else if (/clove/.test(label)) grams.clove ??= per;
        else if (/slice/.test(label)) grams.slice ??= per;
        else if (/stalk/.test(label)) grams.stalk ??= per;
        else if (/\bmedium\b|\beach\b|whole|large|fruit|piece|\bitem\b/.test(label)) grams.each ??= per;
    }
    return grams;
}

/** An FDC food as one of ours. */
export function fdcToFood(f: FdcFood): Food {
    return { key: `fdc:${f.fdcId}`, label: f.description, per100: fdcNutrition(f), grams: fdcGrams(f) };
}

/**
 * The search text for an ingredient name: drop amounts, brackets and
 * preparation words so "2 cups finely chopped fresh kale" searches "kale".
 */
export function usdaQuery(name: string): string {
    return nameKey(name)
        .replace(/\([^)]*\)/g, ' ')
        .replace(/,.*$/, '')
        .replace(/[\d½⅓⅔¼¾⅛⅜⅝⅞/.-]+/g, ' ')
        .replace(/\b(finely|roughly|coarsely|thinly|freshly|chopped|diced|minced|sliced|grated|shredded|crushed|ground|fresh|large|medium|small|optional|to taste|divided|packed|peeled|cups?|tbsp|tsp|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|grams?|g|of|for|the|and|or)\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * The best search result for an ingredient: every word of the query in the
 * description, the food named first ("Kale, raw" over "Soup, kale"), raw over
 * prepared, and SR Legacy (which has cup and piece weights) over Foundation.
 */
export function bestFdcMatch<T extends Pick<FdcFood, 'description' | 'dataType'>>(query: string, foods: T[]): T | null {
    const words = usdaQuery(query).split(' ').filter((w) => w.length > 1);
    if (words.length === 0) return null;
    let best: T | null = null;
    let bestScore = -Infinity;
    foods.forEach((f, i) => {
        const d = f.description.toLowerCase();
        const has = (w: string) => new RegExp(`(^|[^a-z])${escapeRegExp(w)}(s|es)?($|[^a-z])`).test(d);
        const found = words.filter(has).length;
        if (found === 0) return;
        const first = d.split(',')[0];
        let score = (found / words.length) * 10 - i * 0.2;
        if (words.some((w) => first.includes(w))) score += 3;
        if (/\braw\b/.test(d)) score += 1;
        if (/\b(babyfood|baby food|infant formula|restaurant|fast food)\b/.test(d)) score -= 6;
        if (f.dataType === 'SR Legacy') score += 0.5;
        if (score > bestScore) {
            best = f;
            bestScore = score;
        }
    });
    return best;
}
