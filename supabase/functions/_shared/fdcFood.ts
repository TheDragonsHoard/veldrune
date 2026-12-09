/**
 * USDA FoodData Central's answers, read once (health_foundation_phase78).
 *
 * The recipe panel (nutritionMath.ts) counts nine nutrients per 100 g for a
 * label. A food log needs a wider panel — cholesterol, calcium, iron and the
 * vitamins as well — and it needs the label's own portions ("1 cup", "1 slice")
 * with their grams. Keeping both readers here and there means neither has to
 * pretend to be the other, and this one is tested on recorded answers with no
 * key and no network.
 *
 * FDC data are public domain, CC0 1.0; USDA asks for the citation:
 *   U.S. Department of Agriculture, Agricultural Research Service.
 *   FoodData Central, 2019. fdc.nal.usda.gov.
 */

/** The 15 values a logged food keeps, and the nutrient number each comes from. */
export const JOURNAL_NUTRIENTS = [
    'kcal',
    'protein',
    'carbs',
    'fat',
    'fiber',
    'sugar',
    'satFat',
    'cholesterol',
    'sodium',
    'potassium',
    'calcium',
    'iron',
    'vitaminC',
    'vitaminA',
    'vitaminD',
] as const;

export type JournalNutrient = (typeof JOURNAL_NUTRIENTS)[number];

/** FDC nutrient numbers, in the order tried. Energy lists its two forms. */
const NUMBERS: Record<JournalNutrient, string[]> = {
    kcal: ['208', '958'],
    protein: ['203'],
    carbs: ['205'],
    fat: ['204'],
    fiber: ['291'],
    sugar: ['269'],
    satFat: ['606'],
    cholesterol: ['601'],
    sodium: ['307'],
    potassium: ['306'],
    calcium: ['301'],
    iron: ['303'],
    vitaminC: ['401'],
    vitaminA: ['320'],
    vitaminD: ['328'],
};

/** The unit each value is kept in, for labels and for the database columns. */
export const NUTRIENT_UNITS: Record<JournalNutrient, string> = {
    kcal: 'kcal',
    protein: 'g',
    carbs: 'g',
    fat: 'g',
    fiber: 'g',
    sugar: 'g',
    satFat: 'g',
    cholesterol: 'mg',
    sodium: 'mg',
    potassium: 'mg',
    calcium: 'mg',
    iron: 'mg',
    vitaminC: 'mg',
    vitaminA: 'µg',
    vitaminD: 'µg',
};

export const NUTRIENT_LABELS: Record<JournalNutrient, string> = {
    kcal: 'Calories',
    protein: 'Protein',
    carbs: 'Carbohydrates',
    fat: 'Fat',
    fiber: 'Fiber',
    sugar: 'Sugars',
    satFat: 'Saturated fat',
    cholesterol: 'Cholesterol',
    sodium: 'Sodium',
    potassium: 'Potassium',
    calcium: 'Calcium',
    iron: 'Iron',
    vitaminC: 'Vitamin C',
    vitaminA: 'Vitamin A',
    vitaminD: 'Vitamin D',
};

/** One entry of foodNutrients, in any of the three shapes FDC sends. */
export interface FdcNutrient {
    nutrientNumber?: string;
    number?: string;
    nutrientId?: number;
    value?: number;
    amount?: number;
    nutrient?: { number?: string; name?: string };
}

export interface FdcPortion {
    amount?: number;
    gramWeight?: number;
    modifier?: string;
    portionDescription?: string;
    measureUnit?: { name?: string; abbreviation?: string };
}

export interface FdcFood {
    fdcId: number;
    description: string;
    dataType?: string;
    brandOwner?: string;
    brandName?: string;
    servingSize?: number;
    servingSizeUnit?: string;
    foodNutrients?: FdcNutrient[];
    foodPortions?: FdcPortion[];
}

function nutrientNumber(n: FdcNutrient): string {
    return n.nutrientNumber ?? n.number ?? n.nutrient?.number ?? '';
}

function nutrientAmount(n: FdcNutrient): number | null {
    const value = n.amount ?? n.value;
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/** Rounded to two places, so a stored snapshot stays small and readable. */
function round(value: number): number {
    return Math.round(value * 100) / 100;
}

/**
 * The 15 values per 100 g. A nutrient USDA doesn't give is **null**, never 0:
 * "no data" and "none" are different things and the journal says so.
 */
export function readNutrients(food: FdcFood): Record<JournalNutrient, number | null> {
    const out = {} as Record<JournalNutrient, number | null>;
    const entries = food.foodNutrients ?? [];
    for (const key of JOURNAL_NUTRIENTS) {
        let found: number | null = null;
        for (const number of NUMBERS[key]) {
            const hit = entries.find((n) => nutrientNumber(n) === number);
            const value = hit ? nutrientAmount(hit) : null;
            if (value !== null) {
                found = round(value);
                break;
            }
        }
        out[key] = found;
    }
    return out;
}

/** A portion the label or the laboratory gives, with the grams it weighs. */
export interface ServingPortion {
    /** "1 cup", "1 slice", "1 piece". */
    label: string;
    grams: number;
}

/** A food's portions, biggest first, with a duplicate label folded away. */
export function readPortions(food: FdcFood): ServingPortion[] {
    const out: ServingPortion[] = [];
    for (const p of food.foodPortions ?? []) {
        const grams = typeof p.gramWeight === 'number' && p.gramWeight > 0 ? p.gramWeight : 0;
        if (!grams) continue;
        const amount = typeof p.amount === 'number' && p.amount > 0 ? p.amount : 1;
        const unit = p.measureUnit?.name?.toLowerCase().trim() ?? '';
        const modifier = (p.modifier || p.portionDescription || '').trim();
        // A modifier like "100 g" already carries its own amount ("1 100 g" would be wrong)
        const label = unit
            ? `${round(amount)} ${unit}`.replace(/\s+/g, ' ').trim()
            : modifier
              ? /^\d/.test(modifier)
                  ? modifier
                  : `${round(amount)} ${modifier}`
              : `${round(grams)} g`;
        if (out.some((x) => x.label.toLowerCase() === label.toLowerCase())) continue;
        out.push({ label, grams: round(grams) });
    }
    return out.sort((a, b) => b.grams - a.grams);
}

/**
 * The manufacturer's serving, when it is given in grams (a branded food's
 * "28 g"), so the picker can offer it even when portions are missing.
 */
export function readServing(food: FdcFood): ServingPortion | null {
    const size = food.servingSize;
    const unit = (food.servingSizeUnit ?? '').toLowerCase().trim();
    if (typeof size !== 'number' || size <= 0) return null;
    if (unit !== 'g' && unit !== 'gram' && unit !== 'grams') return null;
    return { label: `${round(size)} g`, grams: round(size) };
}

/** Every portion worth offering: the label's own, then the manufacturer's. */
export function servingOptions(food: FdcFood): ServingPortion[] {
    const portions = readPortions(food);
    const serving = readServing(food);
    if (serving && !portions.some((p) => Math.abs(p.grams - serving.grams) < 0.5)) {
        portions.push(serving);
    }
    // 100 g is always there to fall back on, since every value is per 100 g
    if (!portions.some((p) => Math.abs(p.grams - 100) < 0.5)) portions.push({ label: '100 g', grams: 100 });
    return portions.sort((a, b) => a.grams - b.grams);
}

/** One search hit, as the app shows and then logs it. */
export interface FoodSearchRow {
    fdcId: number;
    description: string;
    brand: string | null;
    dataType: string | null;
    /** Values per 100 g; null where USDA has none. */
    per100: Record<JournalNutrient, number | null>;
}

export function readSearchRow(food: FdcFood): FoodSearchRow {
    return {
        fdcId: food.fdcId,
        description: String(food.description ?? '').slice(0, 300),
        brand: (food.brandName ?? food.brandOwner ?? null)?.toString().slice(0, 200) ?? null,
        dataType: food.dataType ?? null,
        per100: readNutrients(food),
    };
}

/** A whole food, for the serving picker. */
export interface FoodDetail extends FoodSearchRow {
    portions: ServingPortion[];
}

export function readFoodDetail(food: FdcFood): FoodDetail {
    return { ...readSearchRow(food), portions: servingOptions(food) };
}

/** The values of a portion, scaled from the per-100 g numbers. */
export function scaleToGrams(
    per100: Record<JournalNutrient, number | null>,
    grams: number,
): Record<JournalNutrient, number | null> {
    const factor = grams / 100;
    const out = {} as Record<JournalNutrient, number | null>;
    for (const key of JOURNAL_NUTRIENTS) {
        const value = per100[key];
        out[key] = value === null ? null : round(value * factor);
    }
    return out;
}

/** The search terms FDC is asked for: trimmed, lowercased, at most 100 characters. */
export function searchTerms(query: string): string {
    return query.trim().replace(/\s+/g, ' ').slice(0, 100);
}

/**
 * FDC's data types worth searching for a food log. FNDDS is "foods as eaten",
 * which is what someone logging a lunch usually means; Branded covers the
 * packet in their hand.
 */
export const DATA_TYPES = ['Foundation', 'SR Legacy', 'Survey (FNDDS)', 'Branded'];
