import { tagsFor, type Tag } from './rules';

/**
 * The substitution guide: for common ingredients, tested swaps with how much
 * to use and what else to change so the recipe still works. Built-in and free.
 * No database import, so tests load it.
 */

// ---------- Amounts ----------

const UNICODE_FRACTIONS: Record<string, number> = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };

/** "1 1/2", "1½", "3/4", "2.5" → a number; null when there isn't one. */
export function parseNumber(text: string): number | null {
    const t = text.trim();
    let m = /^(\d+)\s*([½⅓⅔¼¾⅛⅜⅝⅞])/.exec(t);
    if (m) return Number(m[1]) + UNICODE_FRACTIONS[m[2]];
    m = /^([½⅓⅔¼¾⅛⅜⅝⅞])/.exec(t);
    if (m) return UNICODE_FRACTIONS[m[1]];
    m = /^(\d+)\s+(\d+)\/(\d+)/.exec(t);
    if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
    m = /^(\d+)\/(\d+)/.exec(t);
    if (m) return Number(m[1]) / Number(m[2]);
    m = /^(\d+(?:\.\d+)?)/.exec(t);
    return m ? Number(m[1]) : null;
}

const NICE: [number, string][] = [
    [0.125, '⅛'], [0.25, '¼'], [1 / 3, '⅓'], [0.375, '⅜'], [0.5, '½'], [0.625, '⅝'], [2 / 3, '⅔'], [0.75, '¾'], [0.875, '⅞'],
];

/** A number the way recipes write it: 1½, ¾, 2. */
export function formatNumber(n: number): string {
    if (n <= 0) return '0';
    const whole = Math.floor(n + 1e-9);
    const frac = n - whole;
    if (frac < 0.06) return String(whole);
    if (frac > 0.94) return String(whole + 1);
    const [, glyph] = NICE.reduce((best, cur) => (Math.abs(cur[0] - frac) < Math.abs(best[0] - frac) ? cur : best));
    return whole ? `${whole}${glyph}` : glyph;
}

/** Multiplies the leading amount in "1½ cups" by a factor, keeping the rest. */
export function scaleQuantity(quantity: string, factor: number): string {
    const q = quantity.trim();
    const n = parseNumber(q);
    if (n === null) return q;
    const rest = q.replace(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+\s*[½⅓⅔¼¾⅛⅜⅝⅞]|[½⅓⅔¼¾⅛⅜⅝⅞]|\d+(?:\.\d+)?)/, '').trim();
    return `${formatNumber(n * factor)}${rest ? ` ${rest}` : ''}`;
}

/** Multiplies every amount in a template: "1 tbsp flaxseed + 3 tbsp water" × 2. */
export function scaleTemplate(template: string, times: number): string {
    return template.replace(/\d+(?:\.\d+)?|[½⅓⅔¼¾⅛⅜⅝⅞]/g, (m) => formatNumber((parseNumber(m) ?? 0) * times));
}

// ---------- The guide ----------

export interface SwapOption {
    name: string;
    /** Use this much of the swap per unit of the original (1 = same amount). */
    ratio?: number;
    /** Or: this much per one of the original (eggs), multiplied by the count. */
    per?: string;
    /** What else to change in the method so it still works. */
    method?: string;
    /** Best use, shown beside it. */
    best?: string;
    /** Leave the ingredient out instead (the swap dialog's last choice). */
    omit?: boolean;
    /** A typed-in amount, used as is (your own swap). */
    quantity?: string;
}

interface SwapGroup {
    key: string;
    label: string;
    /** Ingredient names this group covers. */
    match: string[];
    except?: string[];
    options: SwapOption[];
}

const GROUPS: SwapGroup[] = [
    {
        key: 'butter', label: 'Butter', match: ['butter'], except: ['peanut butter', 'almond butter', 'apple butter', 'cocoa butter', 'butternut', 'buttermilk', 'butter bean', 'nut butter', 'vegan butter'],
        options: [
            { name: 'Vegan butter (plant-based sticks)', ratio: 1, best: 'Baking and cooking; closest match' },
            { name: 'Refined coconut oil', ratio: 1, method: 'Use it solid (chilled) for pastry and cookies, melted for cakes.', best: 'Baking' },
            { name: 'Olive oil', ratio: 0.75, method: 'Use in place of melted butter only; not for flaky pastry or creaming with sugar.', best: 'Sautéing, quick breads, muffins' },
            { name: 'Unsweetened applesauce', ratio: 0.5, method: 'For cakes and muffins only. Expect a moister, denser crumb; check doneness a few minutes early.', best: 'Lower-fat baking' },
        ],
    },
    {
        key: 'egg', label: 'Eggs', match: ['egg'], except: ['eggplant', 'egg noodle', 'egg roll', 'eggless', 'flax egg'],
        options: [
            { name: 'Flax egg (ground flaxseed and water)', per: '1 tbsp ground flaxseed + 3 tbsp water', method: 'Stir the flax and water and let it gel 5 minutes. Works as a binder (cookies, muffins, meatballs); not where eggs are the star.', best: 'Binding' },
            { name: 'Aquafaba (chickpea can liquid)', per: '3 tbsp aquafaba', method: 'Whips like egg white for meringue and mousse.', best: 'Whites, meringue' },
            { name: 'Unsweetened applesauce', per: '¼ cup applesauce', method: 'Add ½ tsp extra baking powder per egg replaced. Moist, dense results.', best: 'Cakes, brownies' },
            { name: 'Commercial egg replacer', per: '1 egg\'s worth (follow the package)', best: 'Baking' },
        ],
    },
    {
        key: 'milk', label: 'Milk', match: ['milk'], except: ['buttermilk', 'coconut milk', 'almond milk', 'oat milk', 'soy milk', 'rice milk', 'condensed milk', 'evaporated milk'],
        options: [
            { name: 'Unsweetened oat milk', ratio: 1, best: 'Most cooking and baking; nut-free' },
            { name: 'Unsweetened soy milk', ratio: 1, best: 'Baking (closest protein to milk)' },
            { name: 'Unsweetened almond milk', ratio: 1, best: 'Light sauces, smoothies' },
            { name: 'Lactose-free milk', ratio: 1, best: 'Everything; still dairy' },
        ],
    },
    {
        key: 'buttermilk', label: 'Buttermilk', match: ['buttermilk'],
        options: [
            { name: 'Milk soured with lemon juice', per: '1 cup milk + 1 tbsp lemon juice', method: 'Stir and let stand 5 minutes until it thickens slightly.', best: 'Anything; still dairy' },
            { name: 'Plant milk soured with lemon juice', per: '1 cup unsweetened soy or oat milk + 1 tbsp lemon juice', method: 'Stir and let stand 10 minutes.', best: 'Dairy-free biscuits, pancakes, marinades' },
        ],
    },
    {
        key: 'cream', label: 'Heavy cream', match: ['heavy cream', 'whipping cream', 'double cream'],
        options: [
            { name: 'Full-fat coconut cream', ratio: 1, method: 'Chill the can and scoop the thick part to whip.', best: 'Curries, soups, whipped topping' },
            { name: 'Cashew cream (soaked blended cashews)', ratio: 1, best: 'Creamy pasta sauces, soups' },
            { name: 'Evaporated milk', ratio: 1, best: 'Lower fat; sauces and soups (won\'t whip)' },
            { name: 'Half-and-half', ratio: 1, best: 'Lighter sauces (won\'t whip)' },
        ],
    },
    {
        key: 'sour-cream', label: 'Sour cream', match: ['sour cream'],
        options: [
            { name: 'Plain Greek yogurt', ratio: 1, method: 'Stir in off the heat so it doesn\'t split.', best: 'Dips, toppings, baking; less fat' },
            { name: 'Dairy-free sour cream or cashew cream', ratio: 1, best: 'Dairy-free' },
        ],
    },
    {
        key: 'cheese', label: 'Cheese', match: ['cheese', 'parmesan', 'cheddar', 'mozzarella'], except: ['cream cheese'],
        options: [
            { name: 'Dairy-free cheese shreds', ratio: 1, best: 'Melting on pizza and casseroles' },
            { name: 'Nutritional yeast', ratio: 0.33, method: 'Adds a savory, cheesy flavor; doesn\'t melt.', best: 'Sprinkling, sauces, pasta' },
            { name: 'Reduced-fat cheese', ratio: 1, best: 'Lower saturated fat; still dairy' },
        ],
    },
    {
        key: 'flour', label: 'Wheat flour', match: ['flour'], except: ['almond flour', 'coconut flour', 'rice flour', 'gluten-free', 'oat flour', 'corn flour', 'cassava flour', 'chickpea flour'],
        options: [
            { name: 'Gluten-free 1-to-1 baking flour (with xanthan gum)', ratio: 1, method: 'Let batters rest 15–30 minutes before baking; it improves the texture.', best: 'Cakes, cookies, quick breads, thickening' },
            { name: 'Half whole-wheat flour', ratio: 1, method: 'Replace half the flour with whole-wheat; add 1–2 tsp extra liquid per cup.', best: 'More fiber; still wheat' },
            { name: 'Almond flour', ratio: 1, method: 'Not one-for-one in yeast breads; best in cookies and quick breads, which bake denser and brown faster (lower the oven 25°F).', best: 'Low-carb, gluten-free (tree nut)' },
        ],
    },
    {
        key: 'breadcrumbs', label: 'Breadcrumbs', match: ['breadcrumb', 'bread crumb', 'panko'],
        options: [
            { name: 'Gluten-free breadcrumbs or panko', ratio: 1, best: 'Gluten-free' },
            { name: 'Crushed pork rinds', ratio: 1, best: 'Low-carb coatings' },
            { name: 'Almond flour', ratio: 0.75, best: 'Low-carb, gluten-free binding (tree nut)' },
            { name: 'Certified gluten-free rolled oats', ratio: 1, best: 'Meatloaf and meatballs' },
        ],
    },
    {
        key: 'pasta', label: 'Pasta', match: ['pasta', 'spaghetti', 'linguine', 'fettuccine', 'penne', 'macaroni', 'noodle'], except: ['rice noodle', 'glass noodle', 'egg noodle'],
        options: [
            { name: 'Gluten-free pasta', ratio: 1, method: 'Cook a minute less and rinse briefly if using cold.', best: 'Gluten-free' },
            { name: 'Zucchini noodles', ratio: 2, method: 'Cook only 1–2 minutes, or serve raw; salt and drain to avoid a watery sauce.', best: 'Low-carb' },
            { name: 'Spaghetti squash', ratio: 2, method: 'Roast halved squash 40 minutes at 400°F, then fork into strands.', best: 'Low-carb' },
            { name: 'Chickpea or lentil pasta', ratio: 1, best: 'More protein and fiber; gluten-free' },
        ],
    },
    {
        key: 'rice', label: 'White rice', match: ['white rice', 'rice'], except: ['rice vinegar', 'rice noodle', 'rice flour', 'brown rice', 'wild rice', 'cauliflower rice', 'rice paper'],
        options: [
            { name: 'Cauliflower rice', ratio: 1, method: 'Sauté 5 minutes; add at the end of soups.', best: 'Low-carb' },
            { name: 'Brown rice', ratio: 1, method: 'Needs about twice the cooking time and a little more water.', best: 'More fiber' },
            { name: 'Quinoa', ratio: 1, best: 'More protein; gluten-free' },
        ],
    },
    {
        key: 'sugar', label: 'Sugar', match: ['sugar'], except: ['sugar snap', 'powdered sugar', 'sugar-free'],
        options: [
            { name: 'Allulose or a monk-fruit blend (1:1)', ratio: 1, method: 'Browns faster (allulose); check baked goods early.', best: 'Diabetes, low-carb' },
            { name: 'Honey', ratio: 0.75, method: 'Reduce other liquid by ¼ cup per cup of honey, add ¼ tsp baking soda, and lower the oven 25°F.', best: 'Natural sweetener (still sugar)' },
            { name: 'Maple syrup', ratio: 0.75, method: 'Reduce other liquid by 3 tbsp per cup and lower the oven 25°F.', best: 'Vegan natural sweetener (still sugar)' },
            { name: 'Less sugar', ratio: 0.75, method: 'Most cakes and cookies hold up with a quarter less sugar.', best: 'Simply cutting back' },
        ],
    },
    {
        key: 'soy-sauce', label: 'Soy sauce', match: ['soy sauce'],
        options: [
            { name: 'Tamari (gluten-free)', ratio: 1, best: 'Gluten-free; still soy' },
            { name: 'Coconut aminos', ratio: 1, method: 'Sweeter and less salty; add a pinch of salt if needed.', best: 'Soy-free, about two-thirds less sodium' },
            { name: 'Low-sodium soy sauce', ratio: 1, best: 'Low-sodium' },
        ],
    },
    {
        key: 'broth', label: 'Broth or stock', match: ['broth', 'stock'], except: ['stock pot'],
        options: [
            { name: 'Vegetable broth', ratio: 1, best: 'Vegetarian' },
            { name: 'Low-sodium broth', ratio: 1, method: 'Taste and salt at the end.', best: 'Low-sodium' },
            { name: 'Water plus a parmesan rind or dried mushrooms', ratio: 1, best: 'Savory depth without salty broth' },
        ],
    },
    {
        key: 'bacon', label: 'Bacon', match: ['bacon', 'pancetta'],
        options: [
            { name: 'Turkey bacon', ratio: 1, best: 'No pork; less fat' },
            { name: 'Smoked paprika and a little olive oil', per: '½ tsp smoked paprika + 1 tbsp olive oil (per 2 slices)', best: 'Vegetarian smoky flavor' },
            { name: 'Tempeh or mushroom bacon', ratio: 1, best: 'Vegetarian (tempeh is soy)' },
        ],
    },
    {
        key: 'ground-beef', label: 'Ground meat', match: ['ground beef', 'ground pork', 'ground chuck', 'ground lamb'],
        options: [
            { name: 'Ground turkey', ratio: 1, method: 'Leaner: add 1 tbsp oil and a little extra seasoning.', best: 'Less saturated fat' },
            { name: 'Cooked brown or green lentils', ratio: 1, method: 'About 1 cup cooked lentils per ½ lb meat; add a splash of soy or Worcestershire for depth.', best: 'Vegetarian, more fiber' },
            { name: 'Finely chopped mushrooms and walnuts', ratio: 1, best: 'Vegetarian (tree nut)' },
            { name: 'Plant-based ground', ratio: 1, best: 'Vegetarian; check for soy' },
        ],
    },
    {
        key: 'chicken', label: 'Chicken', match: ['chicken'], except: ['chicken broth', 'chicken stock', 'chickpea'],
        options: [
            { name: 'Chickpeas', ratio: 1, method: 'About 1½ cups cooked per ½ lb chicken; add later so they don\'t turn mushy.', best: 'Vegetarian (chickpeas are high-FODMAP)' },
            { name: 'Extra-firm tofu, pressed', ratio: 1, method: 'Press 20 minutes and cube; brown before adding sauces.', best: 'Vegetarian (soy)' },
        ],
    },
    {
        key: 'shellfish', label: 'Shrimp or shellfish', match: ['shrimp', 'prawn', 'crab', 'lobster', 'scallop'],
        options: [
            { name: 'Firm white fish (cod, halibut)', ratio: 1, best: 'Shellfish allergy (not for fish allergy)' },
            { name: 'Chicken breast, sliced thin', ratio: 1, method: 'Cook through to 165°F; takes longer than shrimp.', best: 'Shellfish or fish allergy' },
            { name: 'Hearts of palm', ratio: 1, best: 'Vegan "crab" cakes and salads' },
        ],
    },
    {
        key: 'peanut-butter', label: 'Peanut butter', match: ['peanut butter'],
        options: [
            { name: 'Sunflower seed butter', ratio: 1, method: 'It can turn green when baked with baking soda; harmless.', best: 'Peanut- and tree-nut-free' },
            { name: 'Almond butter', ratio: 1, best: 'Peanut-free (tree nut)' },
            { name: 'Tahini', ratio: 1, best: 'Peanut-free (sesame)' },
        ],
    },
    {
        key: 'wine', label: 'Wine', match: ['wine'], except: ['vinegar'],
        options: [
            { name: 'Broth plus a splash of vinegar', per: '1 cup broth + 1 tbsp red or white wine vinegar (per cup of wine)', best: 'Alcohol-free cooking' },
            { name: 'Grape juice plus vinegar', per: '1 cup grape juice + 1 tbsp vinegar (per cup of wine)', best: 'Desserts, sweet sauces' },
            { name: 'Non-alcoholic wine', ratio: 1, best: 'Closest flavor' },
        ],
    },
    {
        key: 'mayonnaise', label: 'Mayonnaise', match: ['mayonnaise', 'mayo'], except: ['vegan mayo'],
        options: [
            { name: 'Vegan mayonnaise', ratio: 1, best: 'Egg-free' },
            { name: 'Plain Greek yogurt', ratio: 1, method: 'Tangier; add a little Dijon and lemon.', best: 'Lighter salads and dressings' },
            { name: 'Mashed avocado', ratio: 1, best: 'Egg-free sandwiches' },
        ],
    },
    {
        key: 'fish-sauce', label: 'Fish sauce', match: ['fish sauce'],
        options: [
            { name: 'Soy sauce plus lime juice', per: '1 tbsp soy sauce + ½ tsp lime juice (per tbsp)', best: 'Vegetarian (soy)' },
            { name: 'Vegan fish sauce (seaweed-based)', ratio: 1, best: 'Vegan' },
        ],
    },
    {
        key: 'gelatin', label: 'Gelatin', match: ['gelatin'],
        options: [{ name: 'Agar powder', ratio: 0.5, method: 'Dissolve and boil 1–2 minutes to activate; sets firmer and at room temperature.', best: 'Vegetarian and vegan' }],
    },
    {
        key: 'cornstarch', label: 'Cornstarch', match: ['cornstarch', 'corn starch'],
        options: [
            { name: 'Arrowroot', ratio: 1, method: 'Add near the end; it thins with long cooking.', best: 'Corn-free, glossy sauces' },
            { name: 'Potato starch', ratio: 1, best: 'Corn-free thickening' },
        ],
    },
    {
        key: 'onion-garlic', label: 'Onion or garlic', match: ['onion', 'garlic', 'shallot'], except: ['green onion top', 'garlic oil', 'onion powder'],
        options: [
            { name: 'Garlic-infused olive oil', per: '1 tbsp garlic-infused oil', method: 'The FODMAPs don\'t pass into the oil, so the flavor comes through without them.', best: 'Low-FODMAP' },
            { name: 'Green tops of scallions or chives', ratio: 1, best: 'Low-FODMAP onion flavor' },
            { name: 'A pinch of asafoetida (hing)', per: '⅛ tsp asafoetida', method: 'Fry briefly in oil. Many brands contain wheat; choose a gluten-free one if needed.', best: 'Low-FODMAP' },
        ],
    },
    {
        key: 'tomato', label: 'Tomato', match: ['tomato'], except: ['tomatillo'],
        options: [
            { name: 'Roasted red pepper and pumpkin purée', ratio: 1, method: 'Blend roasted peppers with a little pumpkin for color and body, plus a splash of balsamic.', best: 'Reflux ("nomato" sauce)' },
            { name: 'Fewer tomatoes, more carrots and squash', ratio: 0.5, best: 'Gentler on reflux' },
        ],
    },
    {
        key: 'salt', label: 'Salt', match: ['salt'], except: ['salt pork', 'unsalted', 'salted butter'],
        options: [
            { name: 'Half the salt, plus lemon and herbs', ratio: 0.5, method: 'Finish with lemon juice or zest and fresh herbs to brighten without salt.', best: 'Low-sodium' },
            { name: 'Salt-free herb blend', ratio: 1, best: 'Low-sodium' },
        ],
    },
];

/** The swaps for an ingredient, if the guide has any. */
export function swapGroupFor(ingredientName: string): SwapGroup | null {
    const text = ingredientName.toLowerCase();
    for (const group of GROUPS) {
        let cleaned = text;
        for (const ex of group.except ?? []) cleaned = cleaned.split(ex).join(' ');
        if (group.match.some((m) => cleaned.includes(m))) return group;
    }
    return null;
}

/** The swap's new quantity for the original's. */
export function swapQuantity(option: SwapOption, originalQuantity: string): string {
    if (option.quantity !== undefined) return option.quantity.trim() || originalQuantity;
    if (option.per) {
        const count = parseNumber(originalQuantity) ?? 1;
        return scaleTemplate(option.per, count);
    }
    return option.ratio && originalQuantity.trim() ? scaleQuantity(originalQuantity, option.ratio) : originalQuantity;
}

export interface SwapReview {
    option: SwapOption;
    /** Problem tags the swap clears for the people eating. */
    clears: Tag[];
    /** Problem tags the swap brings in (almond flour adds tree nuts). */
    adds: Tag[];
}

/** How each swap would land with the people eating: what it clears, what it adds. */
export function reviewSwaps(ingredientName: string, options: SwapOption[], problems: Set<Tag>): SwapReview[] {
    const before = tagsFor(ingredientName);
    return options.map((option) => {
        const after = tagsFor(option.name);
        return {
            option,
            clears: [...before].filter((t) => problems.has(t) && !after.has(t)),
            adds: [...after].filter((t) => problems.has(t) && !before.has(t)),
        };
    });
}

export interface AppliedSwap {
    from: { name: string; quantity: string };
    /** Null when the ingredient is left out. */
    to: { name: string; quantity: string } | null;
    method?: string;
}

/** The ingredient list with the swaps in place (left-out ones removed), and what changed. */
export function applySwaps(
    ingredients: { name: string; quantity: string }[],
    swaps: Map<number, SwapOption>,
): { ingredients: { name: string; quantity: string }[]; applied: AppliedSwap[] } {
    const applied: AppliedSwap[] = [];
    const out: { name: string; quantity: string }[] = [];
    ingredients.forEach((ing, i) => {
        const option = swaps.get(i);
        if (!option) {
            out.push(ing);
        } else if (option.omit) {
            applied.push({ from: ing, to: null });
        } else {
            const to = { name: option.name, quantity: swapQuantity(option, ing.quantity) };
            applied.push({ from: ing, to, method: option.method });
            out.push(to);
        }
    });
    return { ingredients: out, applied };
}

/**
 * The steps that open a saved version, one per swap: what changed and what to
 * do differently ("Swapped Butter for Olive oil (1 cup → ¾ cup). Use ...").
 * Steps are lines, so each swap is one line.
 */
export function swapSteps(applied: AppliedSwap[]): string[] {
    return applied.map((a) => {
        if (!a.to) return `Leave out the ${a.from.name.toLowerCase()}.`;
        const amounts = a.from.quantity && a.to.quantity && a.from.quantity !== a.to.quantity ? ` (${a.from.quantity} → ${a.to.quantity})` : '';
        return `Swapped ${a.from.name} for ${a.to.name}${amounts}.${a.method ? ` ${a.method}` : ''}`;
    });
}
