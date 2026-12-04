/**
 * The tailoring rulebook (owner, Dec 3, 2026): what's in an ingredient, what
 * each diet, allergy and health condition means for it, and which garden
 * crops help or need care. Built-in and free; an AI that rewrites recipes can
 * be switched on later (tailorSources.ts). No database import, so tests load it.
 *
 * Matching reads ingredient names, so it can miss things a label would show
 * (a brand of broth with gluten, say). The app says so where it matters.
 * The keys match the checks in diet_health_phase41.sql.
 */

// ---------- What people can record ----------

export const DIET_OPTIONS = [
    { key: 'vegetarian', label: 'Vegetarian' },
    { key: 'vegan', label: 'Vegan' },
    { key: 'pescatarian', label: 'Pescatarian' },
    { key: 'gluten_free', label: 'Gluten-free' },
    { key: 'dairy_free', label: 'Dairy-free' },
    { key: 'low_carb', label: 'Low-carb' },
    { key: 'low_sodium', label: 'Low-sodium' },
    { key: 'halal', label: 'Halal' },
    { key: 'kosher', label: 'Kosher' },
    { key: 'no_pork', label: 'No pork' },
    { key: 'no_alcohol', label: 'No alcohol' },
    { key: 'low_fodmap', label: 'Low-FODMAP' },
] as const;

export const ALLERGY_OPTIONS = [
    { key: 'milk', label: 'Milk' },
    { key: 'egg', label: 'Eggs' },
    { key: 'peanut', label: 'Peanuts' },
    { key: 'tree_nut', label: 'Tree nuts' },
    { key: 'soy', label: 'Soy' },
    { key: 'wheat', label: 'Wheat' },
    { key: 'fish', label: 'Fish' },
    { key: 'shellfish', label: 'Shellfish' },
    { key: 'sesame', label: 'Sesame' },
] as const;

export const CONDITION_OPTIONS = [
    { key: 'diabetes', label: 'Diabetes or prediabetes' },
    { key: 'high_blood_pressure', label: 'High blood pressure' },
    { key: 'high_cholesterol', label: 'High cholesterol' },
    { key: 'celiac', label: 'Celiac disease' },
    { key: 'lactose_intolerance', label: 'Lactose intolerance' },
    { key: 'kidney_disease', label: 'Kidney disease' },
    { key: 'kidney_stones', label: 'Kidney stones' },
    { key: 'gout', label: 'Gout' },
    { key: 'reflux', label: 'Acid reflux (GERD)' },
    { key: 'ibs', label: 'Irritable bowel syndrome' },
    { key: 'blood_thinners', label: 'Taking warfarin (blood thinner)' },
    { key: 'pregnancy', label: 'Pregnancy' },
] as const;

export type DietKey = (typeof DIET_OPTIONS)[number]['key'];
export type AllergyKey = (typeof ALLERGY_OPTIONS)[number]['key'];
export type ConditionKey = (typeof CONDITION_OPTIONS)[number]['key'];

export interface Profile {
    personId: string;
    name: string;
    diets: string[];
    allergies: string[];
    /** Free-text foods to avoid. */
    avoid: string[];
    /** Only present when the viewer may see them. */
    conditions: string[];
}

// ---------- What's in an ingredient ----------

export type Tag =
    | 'meat' | 'poultry' | 'pork' | 'fish' | 'shellfish' | 'gelatin' | 'honey'
    | 'dairy' | 'egg' | 'gluten' | 'wheat' | 'peanut' | 'tree_nut' | 'soy' | 'sesame' | 'alcohol'
    | 'high_sodium' | 'added_sugar' | 'refined_carb' | 'sat_fat' | 'oxalate' | 'purine'
    | 'vitamin_k' | 'high_fodmap' | 'reflux' | 'potassium' | 'phosphorus' | 'pregnancy_risk' | 'cranberry';

interface TagRule {
    tag: Tag;
    words: string[];
    /** Phrases that look like a match but aren't (almond milk isn't dairy). */
    except?: string[];
}

const NUT_MILKS = ['almond milk', 'oat milk', 'soy milk', 'rice milk', 'cashew milk', 'coconut milk', 'coconut cream', 'hemp milk', 'pea milk'];
const NOT_DAIRY_BUTTERS = ['peanut butter', 'almond butter', 'cashew butter', 'apple butter', 'cocoa butter', 'sunflower butter', 'sunflower seed butter', 'nut butter', 'vegan butter', 'plant butter', 'seed butter', 'butternut', 'butter bean', 'butter lettuce'];

const TAG_RULES: TagRule[] = [
    { tag: 'meat', words: ['beef', 'steak', 'ribeye', 'rib eye', 'sirloin', 'filet mignon', 'flank', 'chuck', 'tri-tip', 'prime rib', 'pot roast', 'ground chuck', 'brisket', 'short rib', 'lamb', 'veal', 'venison', 'bison', 'goat meat', 'oxtail', 'beef broth', 'beef stock', 'meatball', 'liver', 'pepperoni', 'salami', 'hot dog'] },
    { tag: 'pork', words: ['pork', 'bacon', 'ham', 'prosciutto', 'pancetta', 'chorizo', 'pepperoni', 'salami', 'lard', 'guanciale', 'salt pork', 'fatback', 'ham hock', 'sausage'], except: ['chicken sausage', 'turkey sausage', 'vegan sausage', 'turkey bacon', 'hamburger bun', 'graham'] },
    { tag: 'meat', words: ['pork', 'bacon', 'ham', 'prosciutto', 'pancetta', 'chorizo', 'lard', 'sausage', 'ham hock'], except: ['vegan sausage', 'hamburger bun', 'graham'] },
    { tag: 'poultry', words: ['chicken', 'turkey', 'duck', 'quail', 'cornish hen', 'chicken broth', 'chicken stock'], except: ['chickpea'] },
    { tag: 'fish', words: ['salmon', 'tuna', 'cod', 'tilapia', 'halibut', 'trout', 'catfish', 'sardine', 'anchov', 'mackerel', 'snapper', 'swordfish', 'mahi', 'haddock', 'fish', 'worcestershire'], except: ['vegan worcestershire', 'swedish fish'] },
    { tag: 'shellfish', words: ['shrimp', 'prawn', 'crab', 'lobster', 'scallop', 'clam', 'mussel', 'oyster', 'crawfish', 'crayfish', 'langoustine'] },
    { tag: 'gelatin', words: ['gelatin', 'gelatine', 'jell-o', 'marshmallow'], except: ['vegan marshmallow'] },
    { tag: 'honey', words: ['honey'] },
    {
        tag: 'dairy',
        words: ['milk', 'butter', 'cream', 'cheese', 'yogurt', 'yoghurt', 'ghee', 'parmesan', 'mozzarella', 'cheddar', 'ricotta', 'feta', 'half-and-half', 'half and half', 'whey', 'casein', 'ice cream', 'buttermilk', 'kefir', 'mascarpone', 'brie', 'gruyere', 'queso'],
        except: [...NUT_MILKS, ...NOT_DAIRY_BUTTERS, 'cream of tartar', 'dairy-free', 'vegan', 'non-dairy', 'nondairy', 'coconut yogurt', 'cream soda', 'ice cream salt'],
    },
    { tag: 'egg', words: ['egg', 'mayonnaise', 'mayo', 'meringue', 'aioli'], except: ['eggplant', 'vegan mayo', 'egg replacer', 'flax egg', 'eggless'] },
    {
        tag: 'wheat',
        words: ['flour', 'bread', 'breadcrumb', 'panko', 'pasta', 'spaghetti', 'macaroni', 'noodle', 'lasagna', 'couscous', 'bulgur', 'farro', 'semolina', 'wheat', 'soy sauce', 'cracker', 'tortilla', 'pie crust', 'biscuit', 'crouton', 'seitan', 'orzo', 'pita', 'bun', 'roll', 'dough'],
        except: ['almond flour', 'coconut flour', 'rice flour', 'gluten-free', 'gluten free', 'corn tortilla', 'rice noodle', 'glass noodle', 'buckwheat', 'tamari', 'cornbread', 'corn flour', 'cassava flour', 'oat flour', 'chickpea flour', 'tapioca flour', 'rolled', 'roll of'],
    },
    { tag: 'gluten', words: ['barley', 'rye', 'malt', 'beer', 'brewer'], except: ['gluten-free beer', 'malt vinegar'] },
    { tag: 'peanut', words: ['peanut'] },
    { tag: 'tree_nut', words: ['almond', 'walnut', 'pecan', 'cashew', 'pistachio', 'hazelnut', 'macadamia', 'pine nut', 'brazil nut', 'chestnut', 'praline', 'marzipan', 'nutella'], except: ['water chestnut'] },
    { tag: 'soy', words: ['soy', 'tofu', 'tempeh', 'edamame', 'miso', 'tamari'] },
    { tag: 'sesame', words: ['sesame', 'tahini'] },
    { tag: 'alcohol', words: ['wine', 'beer', 'vodka', 'rum', 'bourbon', 'whiskey', 'whisky', 'brandy', 'sherry', 'mirin', 'sake', 'liqueur', 'tequila', 'gin', 'cognac', 'marsala', 'vermouth'], except: ['wine vinegar', 'sherry vinegar', 'rice wine vinegar', 'ginger', 'gingerbread', 'non-alcoholic', 'root beer', 'wine-free'] },
    { tag: 'high_sodium', words: ['soy sauce', 'fish sauce', 'bacon', 'ham', 'salami', 'prosciutto', 'pepperoni', 'sausage', 'anchov', 'olive', 'caper', 'pickle', 'bouillon', 'stock cube', 'broth', 'feta', 'parmesan', 'cured', 'salt pork', 'kimchi', 'sauerkraut', 'teriyaki', 'oyster sauce', 'hoisin'], except: ['low-sodium', 'low sodium', 'no-salt', 'unsalted', 'olive oil', 'sodium-free'] },
    { tag: 'added_sugar', words: ['sugar', 'honey', 'maple syrup', 'corn syrup', 'molasses', 'agave', 'condensed milk', 'syrup', 'jam', 'jelly', 'frosting', 'candy', 'chocolate chip'], except: ['sugar snap', 'sugar-free', 'sugar free', 'no sugar'] },
    { tag: 'refined_carb', words: ['flour', 'pasta', 'spaghetti', 'noodle', 'white rice', 'rice', 'bread', 'potato', 'cornstarch', 'tortilla', 'cracker', 'breadcrumb', 'panko', 'couscous', 'orzo', 'macaroni'], except: ['almond flour', 'coconut flour', 'sweet potato', 'brown rice', 'wild rice', 'cauliflower rice', 'whole wheat', 'whole-wheat', 'whole grain'] },
    { tag: 'sat_fat', words: ['butter', 'heavy cream', 'whipping cream', 'cream cheese', 'bacon', 'lard', 'shortening', 'coconut oil', 'ghee', 'sausage', 'cheddar', 'brie', 'short rib'], except: NOT_DAIRY_BUTTERS },
    { tag: 'oxalate', words: ['spinach', 'rhubarb', 'beet', 'chard', 'almond', 'cocoa', 'cacao', 'okra', 'buckwheat'] },
    { tag: 'purine', words: ['liver', 'kidney', 'sweetbread', 'anchov', 'sardine', 'mussel', 'scallop', 'herring', 'trout', 'venison', 'beer', 'organ meat', 'gravy'], except: ['kidney bean'] },
    { tag: 'vitamin_k', words: ['kale', 'spinach', 'collard', 'turnip green', 'mustard green', 'chard', 'broccoli', 'brussels', 'parsley', 'cabbage'] },
    { tag: 'high_fodmap', words: ['onion', 'garlic', 'shallot', 'leek', 'apple', 'pear', 'honey', 'chickpea', 'lentil', 'kidney bean', 'black bean', 'cauliflower', 'mushroom', 'cashew', 'pistachio', 'watermelon', 'asparagus', 'agave', 'inulin'], except: ['garlic-infused oil', 'garlic oil', 'green onion top', 'pineapple', 'chives'] },
    { tag: 'reflux', words: ['tomato', 'chili', 'chile', 'jalapeño', 'jalapeno', 'cayenne', 'hot sauce', 'sriracha', 'lemon', 'lime', 'orange', 'grapefruit', 'mint', 'peppermint', 'chocolate', 'coffee', 'espresso', 'garlic', 'onion'] },
    { tag: 'potassium', words: ['potato', 'sweet potato', 'banana', 'tomato', 'spinach', 'avocado', 'bean', 'orange', 'squash', 'yogurt', 'dried apricot', 'raisin', 'lentil'], except: ['green bean'] },
    { tag: 'phosphorus', words: ['cheese', 'milk', 'yogurt', 'cola', 'nut', 'almond', 'bean', 'lentil', 'bran', 'chocolate', 'processed'], except: [...NUT_MILKS, 'nutmeg', 'butternut', 'coconut', 'green bean'] },
    { tag: 'pregnancy_risk', words: ['raw egg', 'unpasteurized', 'raw milk', 'brie', 'camembert', 'blue cheese', 'gorgonzola', 'queso fresco', 'deli meat', 'lunch meat', 'sushi', 'sashimi', 'raw fish', 'swordfish', 'shark', 'king mackerel', 'tilefish', 'bigeye tuna', 'liver', 'sprout', 'pâté', 'pate'] },
    { tag: 'cranberry', words: ['cranberr'] },
];

function contains(text: string, phrase: string): boolean {
    // Word start, so "ham" isn't found in "graham" and "egg" not in "nutmeg"
    const escaped = phrase.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z])${escaped}`).test(text);
}

/** Words that say an ingredient is free of something, whatever else its name says. */
const FREE_OF: [string, Tag[]][] = [
    ['gluten-free', ['gluten', 'wheat']],
    ['gluten free', ['gluten', 'wheat']],
    ['dairy-free', ['dairy']],
    ['dairy free', ['dairy']],
    ['non-dairy', ['dairy']],
    ['egg-free', ['egg']],
    ['nut-free', ['tree_nut', 'peanut']],
    ['vegan', ['dairy', 'egg', 'meat', 'poultry', 'pork', 'fish', 'shellfish', 'gelatin', 'honey']],
    ['plant-based', ['meat', 'poultry', 'pork', 'dairy']],
    ['low-sodium', ['high_sodium']],
    ['low sodium', ['high_sodium']],
    ['sugar-free', ['added_sugar']],
    ['non-alcoholic', ['alcohol']],
    ['alcohol-free', ['alcohol']],
];

/** What an ingredient is: dairy, gluten, high-sodium... */
export function tagsFor(ingredientName: string): Set<Tag> {
    const text = ingredientName.toLowerCase();
    const tags = new Set<Tag>();
    for (const rule of TAG_RULES) {
        let cleaned = text;
        for (const ex of rule.except ?? []) cleaned = cleaned.split(ex).join(' ');
        if (rule.words.some((w) => contains(cleaned, w))) tags.add(rule.tag);
    }
    // Gluten includes all wheat
    if (tags.has('wheat')) tags.add('gluten');
    for (const [phrase, cleared] of FREE_OF) if (text.includes(phrase)) for (const tag of cleared) tags.delete(tag);
    return tags;
}

// ---------- What each need means ----------

export type Severity = 'allergy' | 'avoid' | 'limit' | 'watch';

interface NeedRule {
    tag: Tag;
    severity: Severity;
    why: string;
}

const TAG_LABELS: Record<Tag, string> = {
    meat: 'meat', poultry: 'poultry', pork: 'pork', fish: 'fish', shellfish: 'shellfish', gelatin: 'gelatin', honey: 'honey',
    dairy: 'dairy', egg: 'egg', gluten: 'gluten', wheat: 'wheat', peanut: 'peanuts', tree_nut: 'tree nuts', soy: 'soy', sesame: 'sesame', alcohol: 'alcohol',
    high_sodium: 'a lot of sodium', added_sugar: 'added sugar', refined_carb: 'refined starch', sat_fat: 'saturated fat', oxalate: 'oxalates',
    purine: 'purines', vitamin_k: 'vitamin K', high_fodmap: 'high-FODMAP foods', reflux: 'common reflux triggers', potassium: 'potassium',
    phosphorus: 'phosphorus', pregnancy_risk: 'a food to avoid in pregnancy', cranberry: 'cranberry',
};

export function tagLabel(tag: Tag): string {
    return TAG_LABELS[tag];
}

const DIET_RULES: Record<DietKey, NeedRule[]> = {
    vegetarian: (['meat', 'poultry', 'pork', 'fish', 'shellfish', 'gelatin'] as Tag[]).map((tag) => ({ tag, severity: 'avoid', why: 'Vegetarian' })),
    vegan: (['meat', 'poultry', 'pork', 'fish', 'shellfish', 'gelatin', 'dairy', 'egg', 'honey'] as Tag[]).map((tag) => ({ tag, severity: 'avoid', why: 'Vegan' })),
    pescatarian: (['meat', 'poultry', 'pork', 'gelatin'] as Tag[]).map((tag) => ({ tag, severity: 'avoid', why: 'Pescatarian' })),
    gluten_free: [{ tag: 'gluten', severity: 'avoid', why: 'Gluten-free' }],
    dairy_free: [{ tag: 'dairy', severity: 'avoid', why: 'Dairy-free' }],
    low_carb: [
        { tag: 'added_sugar', severity: 'limit', why: 'Low-carb' },
        { tag: 'refined_carb', severity: 'limit', why: 'Low-carb' },
    ],
    low_sodium: [{ tag: 'high_sodium', severity: 'limit', why: 'Low-sodium' }],
    halal: [
        { tag: 'pork', severity: 'avoid', why: 'Halal' },
        { tag: 'alcohol', severity: 'avoid', why: 'Halal' },
        { tag: 'gelatin', severity: 'watch', why: 'Halal (check the gelatin\'s source)' },
    ],
    kosher: [
        { tag: 'pork', severity: 'avoid', why: 'Kosher' },
        { tag: 'shellfish', severity: 'avoid', why: 'Kosher' },
        { tag: 'gelatin', severity: 'watch', why: 'Kosher (check the gelatin\'s source)' },
    ],
    no_pork: [{ tag: 'pork', severity: 'avoid', why: 'No pork' }],
    no_alcohol: [{ tag: 'alcohol', severity: 'avoid', why: 'No alcohol (cooking doesn\'t remove all of it)' }],
    low_fodmap: [{ tag: 'high_fodmap', severity: 'limit', why: 'Low-FODMAP' }],
};

const ALLERGY_TAGS: Record<AllergyKey, Tag> = {
    milk: 'dairy', egg: 'egg', peanut: 'peanut', tree_nut: 'tree_nut', soy: 'soy', wheat: 'wheat', fish: 'fish', shellfish: 'shellfish', sesame: 'sesame',
};

const CONDITION_RULES: Record<ConditionKey, NeedRule[]> = {
    diabetes: [
        { tag: 'added_sugar', severity: 'limit', why: 'Diabetes: added sugar raises blood sugar fast' },
        { tag: 'refined_carb', severity: 'watch', why: 'Diabetes: watch the portion of refined starch' },
    ],
    high_blood_pressure: [{ tag: 'high_sodium', severity: 'limit', why: 'High blood pressure: salty ingredients add up' }],
    high_cholesterol: [{ tag: 'sat_fat', severity: 'limit', why: 'High cholesterol: saturated fat raises LDL' }],
    celiac: [{ tag: 'gluten', severity: 'avoid', why: 'Celiac: even traces of gluten cause harm' }],
    lactose_intolerance: [{ tag: 'dairy', severity: 'limit', why: 'Lactose intolerance (hard cheese and yogurt are often fine)' }],
    kidney_disease: [
        { tag: 'potassium', severity: 'limit', why: 'Kidney disease: potassium (follow your renal dietitian\'s limits)' },
        { tag: 'phosphorus', severity: 'limit', why: 'Kidney disease: phosphorus' },
        { tag: 'high_sodium', severity: 'limit', why: 'Kidney disease: sodium' },
    ],
    kidney_stones: [
        { tag: 'oxalate', severity: 'limit', why: 'Kidney stones: high in oxalates' },
        { tag: 'high_sodium', severity: 'watch', why: 'Kidney stones: salt raises calcium in urine' },
    ],
    gout: [
        { tag: 'purine', severity: 'limit', why: 'Gout: high in purines' },
        { tag: 'alcohol', severity: 'limit', why: 'Gout: alcohol, especially beer, can trigger flares' },
    ],
    reflux: [{ tag: 'reflux', severity: 'watch', why: 'Reflux: a common trigger' }],
    ibs: [{ tag: 'high_fodmap', severity: 'watch', why: 'IBS: high-FODMAP' }],
    blood_thinners: [
        { tag: 'vitamin_k', severity: 'watch', why: 'Warfarin: keep vitamin K steady from week to week; don\'t suddenly add or drop it' },
        { tag: 'cranberry', severity: 'watch', why: 'Warfarin: large amounts of cranberry may interact' },
    ],
    pregnancy: [
        { tag: 'pregnancy_risk', severity: 'avoid', why: 'Pregnancy: risk of listeria, mercury or too much vitamin A' },
        { tag: 'alcohol', severity: 'avoid', why: 'Pregnancy: no amount of alcohol is known to be safe' },
    ],
};

export interface Flag {
    personId: string;
    name: string;
    ingredient: string;
    tag: Tag | null;
    severity: Severity;
    why: string;
}

const SEVERITY_ORDER: Record<Severity, number> = { allergy: 0, avoid: 1, limit: 2, watch: 3 };

export function worst(flags: Pick<Flag, 'severity'>[]): Severity | null {
    return flags.length ? [...flags].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])[0].severity : null;
}

/** Everything in a recipe that matters to one person, most serious first. */
export function flagsFor(profile: Profile, ingredients: { name: string }[]): Flag[] {
    const flags: Flag[] = [];
    const add = (ingredient: string, tag: Tag | null, severity: Severity, why: string) => {
        if (!flags.some((f) => f.ingredient === ingredient && f.why === why)) {
            flags.push({ personId: profile.personId, name: profile.name, ingredient, tag, severity, why });
        }
    };
    const tagged = ingredients.map((i) => ({ name: i.name, tags: tagsFor(i.name) }));

    for (const { name, tags } of tagged) {
        for (const a of profile.allergies) {
            const tag = ALLERGY_TAGS[a as AllergyKey];
            if (tag && tags.has(tag)) add(name, tag, 'allergy', `Allergy: ${TAG_LABELS[tag]}`);
        }
        for (const d of profile.diets) {
            for (const r of DIET_RULES[d as DietKey] ?? []) if (tags.has(r.tag)) add(name, r.tag, r.severity, `${r.why}: contains ${TAG_LABELS[r.tag]}`);
        }
        for (const c of profile.conditions) {
            for (const r of CONDITION_RULES[c as ConditionKey] ?? []) if (tags.has(r.tag)) add(name, r.tag, r.severity, r.why);
        }
        for (const word of profile.avoid) {
            if (word.trim() && name.toLowerCase().includes(word.trim().toLowerCase())) add(name, null, 'avoid', `Avoids ${word.trim()}`);
        }
    }
    // Kosher: meat or poultry together with dairy
    if (profile.diets.includes('kosher')) {
        const meat = tagged.find((t) => t.tags.has('meat') || t.tags.has('poultry'));
        const dairy = tagged.find((t) => t.tags.has('dairy'));
        if (meat && dairy) add(dairy.name, 'dairy', 'avoid', `Kosher: meat (${meat.name}) with dairy`);
    }
    return flags.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

/** Whether a recipe suits someone: nothing to avoid, or only things to limit or watch. */
export function fitFor(flags: Flag[]): 'fits' | 'caution' | 'conflict' {
    const w = worst(flags);
    if (!w) return 'fits';
    return w === 'allergy' || w === 'avoid' ? 'conflict' : 'caution';
}

/** Tags that make an ingredient a problem for someone, for choosing a swap. */
export function problemTags(profile: Profile): Set<Tag> {
    const tags = new Set<Tag>();
    for (const a of profile.allergies) if (ALLERGY_TAGS[a as AllergyKey]) tags.add(ALLERGY_TAGS[a as AllergyKey]);
    for (const d of profile.diets) for (const r of DIET_RULES[d as DietKey] ?? []) tags.add(r.tag);
    for (const c of profile.conditions) for (const r of CONDITION_RULES[c as ConditionKey] ?? []) if (r.severity !== 'watch') tags.add(r.tag);
    return tags;
}

// ---------- The garden ----------

export interface GardenNote {
    cropKey: string;
    kind: 'helpful' | 'caution';
    why: string;
}

/** Crops that suit, or need care with, each condition. */
const CONDITION_CROPS: Partial<Record<ConditionKey, GardenNote[]>> = {
    diabetes: [
        ...['green-beans', 'okra', 'collards', 'kale', 'broccoli', 'cauliflower', 'summer-squash', 'cucumber', 'lettuce', 'spinach', 'pepper', 'southern-peas'].map((cropKey) => ({ cropKey, kind: 'helpful' as const, why: 'Low in starch and high in fiber' })),
        ...['corn', 'potato', 'sweet-potato'].map((cropKey) => ({ cropKey, kind: 'caution' as const, why: 'Starchy: mind the portion' })),
    ],
    high_blood_pressure: [
        ...['beet', 'spinach', 'kale', 'collards', 'chard', 'arugula'].map((cropKey) => ({ cropKey, kind: 'helpful' as const, why: 'Nitrates and potassium can help lower blood pressure' })),
        ...['sweet-potato', 'tomato', 'garlic'].map((cropKey) => ({ cropKey, kind: 'helpful' as const, why: 'Potassium-rich and flavorful without salt' })),
    ],
    high_cholesterol: ['okra', 'eggplant', 'green-beans', 'southern-peas', 'edamame', 'artichoke', 'apple', 'blueberry'].map((cropKey) => ({ cropKey, kind: 'helpful' as const, why: 'Soluble fiber helps lower LDL' })),
    kidney_stones: ['spinach', 'rhubarb', 'chard', 'beet', 'okra'].map((cropKey) => ({ cropKey, kind: 'caution' as const, why: 'High in oxalates' })),
    kidney_disease: [
        ...['potato', 'sweet-potato', 'tomato', 'spinach', 'winter-squash', 'beet'].map((cropKey) => ({ cropKey, kind: 'caution' as const, why: 'High in potassium' })),
        ...['cabbage', 'cauliflower', 'green-beans', 'lettuce', 'cucumber', 'pepper', 'blueberry', 'strawberry', 'apple'].map((cropKey) => ({ cropKey, kind: 'helpful' as const, why: 'Lower in potassium' })),
    ],
    gout: [{ cropKey: 'cherry', kind: 'helpful', why: 'Cherries may lower the risk of flares (some evidence)' }],
    reflux: ['tomato', 'hot-pepper', 'mint', 'onion', 'garlic', 'meyer-lemon'].map((cropKey) => ({ cropKey, kind: 'caution' as const, why: 'A common reflux trigger' })),
    ibs: [
        ...['onion', 'garlic', 'leek', 'shallot', 'asparagus', 'cauliflower', 'apple', 'pear', 'watermelon'].map((cropKey) => ({ cropKey, kind: 'caution' as const, why: 'High-FODMAP' })),
        ...['carrot', 'summer-squash', 'lettuce', 'spinach', 'cucumber', 'tomato', 'pepper', 'strawberry', 'blueberry', 'chives', 'ginger'].map((cropKey) => ({ cropKey, kind: 'helpful' as const, why: 'Low-FODMAP' })),
    ],
    blood_thinners: ['kale', 'collards', 'spinach', 'chard', 'mustard-greens', 'turnip', 'broccoli', 'brussels-sprouts', 'parsley', 'cabbage'].map((cropKey) => ({ cropKey, kind: 'caution' as const, why: 'High in vitamin K: keep the amount you eat steady' })),
    pregnancy: [
        ...['spinach', 'kale', 'collards', 'green-beans', 'southern-peas', 'broccoli', 'asparagus'].map((cropKey) => ({ cropKey, kind: 'helpful' as const, why: 'Rich in folate' })),
        ...['comfrey', 'borage', 'yarrow', 'sage', 'tarragon', 'parsley'].map((cropKey) => ({ cropKey, kind: 'caution' as const, why: 'Avoid medicinal amounts in pregnancy' })),
    ],
};

/** What the garden means for one person's conditions. */
export function gardenNotes(profile: Pick<Profile, 'conditions'>): GardenNote[] {
    return profile.conditions.flatMap((c) => CONDITION_CROPS[c as ConditionKey] ?? []);
}
