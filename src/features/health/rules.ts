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

export interface NeedOption {
    key: string;
    label: string;
    group: string;
    /** A short explanation under the label. */
    hint?: string;
}

export const DIET_OPTIONS = [
    { key: 'vegetarian', label: 'Vegetarian', group: 'Plant-based' },
    { key: 'lacto_vegetarian', label: 'Lacto-vegetarian', group: 'Plant-based', hint: 'Dairy, no eggs' },
    { key: 'ovo_vegetarian', label: 'Ovo-vegetarian', group: 'Plant-based', hint: 'Eggs, no dairy' },
    { key: 'vegan', label: 'Vegan', group: 'Plant-based' },
    { key: 'pescatarian', label: 'Pescatarian', group: 'Plant-based', hint: 'Fish, no other meat' },
    { key: 'halal', label: 'Halal', group: 'Faith and culture' },
    { key: 'kosher', label: 'Kosher', group: 'Faith and culture' },
    { key: 'jain', label: 'Jain', group: 'Faith and culture', hint: 'Vegetarian, no eggs, honey or root vegetables' },
    { key: 'buddhist_vegetarian', label: 'Buddhist vegetarian', group: 'Faith and culture', hint: 'Vegetarian, without onion, garlic and their kin' },
    { key: 'ital', label: 'Ital (Rastafari)', group: 'Faith and culture', hint: 'No meat or alcohol, little salt' },
    { key: 'no_beef', label: 'No beef', group: 'Faith and culture' },
    { key: 'no_pork', label: 'No pork', group: 'Faith and culture' },
    { key: 'no_alcohol', label: 'No alcohol', group: 'Faith and culture' },
    { key: 'no_red_meat', label: 'No red meat', group: 'Faith and culture' },
    { key: 'no_allium', label: 'No onion or garlic', group: 'Faith and culture' },
    { key: 'gluten_free', label: 'Gluten-free', group: 'Eating style' },
    { key: 'dairy_free', label: 'Dairy-free', group: 'Eating style' },
    { key: 'low_carb', label: 'Low-carb', group: 'Eating style' },
    { key: 'keto', label: 'Keto', group: 'Eating style' },
    { key: 'paleo', label: 'Paleo', group: 'Eating style', hint: 'No grains, legumes, dairy or added sugar' },
    { key: 'mediterranean', label: 'Mediterranean', group: 'Eating style' },
    { key: 'dash', label: 'DASH', group: 'Eating style', hint: 'For blood pressure: less salt, saturated fat and sugar' },
    { key: 'low_sodium', label: 'Low-sodium', group: 'Eating style' },
    { key: 'low_fat', label: 'Low-fat', group: 'Eating style' },
    { key: 'low_sugar', label: 'Low-sugar', group: 'Eating style' },
    { key: 'low_fodmap', label: 'Low-FODMAP', group: 'Eating style' },
    { key: 'no_caffeine', label: 'No caffeine', group: 'Eating style' },
    { key: 'no_nightshades', label: 'No nightshades', group: 'Eating style', hint: 'Tomatoes, potatoes, peppers, eggplant' },
] as const satisfies readonly NeedOption[];

export const ALLERGY_OPTIONS = [
    { key: 'milk', label: 'Milk', group: 'Major allergens' },
    { key: 'egg', label: 'Eggs', group: 'Major allergens' },
    { key: 'peanut', label: 'Peanuts', group: 'Major allergens' },
    { key: 'tree_nut', label: 'Tree nuts', group: 'Major allergens' },
    { key: 'soy', label: 'Soy', group: 'Major allergens' },
    { key: 'wheat', label: 'Wheat', group: 'Major allergens' },
    { key: 'fish', label: 'Fish', group: 'Major allergens' },
    { key: 'shellfish', label: 'Shellfish', group: 'Major allergens', hint: 'Shrimp, crab and lobster; clams, mussels, oysters and squid' },
    { key: 'sesame', label: 'Sesame', group: 'Major allergens' },
    { key: 'mustard', label: 'Mustard', group: 'Also common' },
    { key: 'celery', label: 'Celery', group: 'Also common' },
    { key: 'lupin', label: 'Lupin', group: 'Also common' },
    { key: 'sulfites', label: 'Sulfites', group: 'Also common', hint: 'Wine, dried fruit, some pickles' },
    { key: 'corn', label: 'Corn', group: 'Also common' },
    { key: 'coconut', label: 'Coconut', group: 'Also common' },
    { key: 'buckwheat', label: 'Buckwheat', group: 'Also common' },
    { key: 'alpha_gal', label: 'Red meat (alpha-gal)', group: 'Also common', hint: 'Beef, pork, lamb and gelatin; some react to dairy' },
] as const satisfies readonly NeedOption[];

export const CONDITION_OPTIONS = [
    { key: 'high_blood_pressure', label: 'High blood pressure', group: 'Heart and blood' },
    { key: 'high_cholesterol', label: 'High cholesterol', group: 'Heart and blood' },
    { key: 'heart_disease', label: 'Heart disease', group: 'Heart and blood' },
    { key: 'heart_failure', label: 'Heart failure', group: 'Heart and blood' },
    { key: 'anemia', label: 'Iron-deficiency anemia', group: 'Heart and blood' },
    { key: 'diabetes', label: 'Diabetes or prediabetes', group: 'Hormones and metabolism' },
    { key: 'pcos', label: 'PCOS', group: 'Hormones and metabolism' },
    { key: 'hypothyroidism', label: 'Underactive thyroid', group: 'Hormones and metabolism' },
    { key: 'gout', label: 'Gout', group: 'Hormones and metabolism' },
    { key: 'pku', label: 'Phenylketonuria (PKU)', group: 'Hormones and metabolism' },
    { key: 'osteoporosis', label: 'Osteoporosis', group: 'Hormones and metabolism' },
    { key: 'celiac', label: 'Celiac disease', group: 'Digestion' },
    { key: 'lactose_intolerance', label: 'Lactose intolerance', group: 'Digestion' },
    { key: 'fructose_intolerance', label: 'Fructose intolerance', group: 'Digestion' },
    { key: 'histamine_intolerance', label: 'Histamine intolerance', group: 'Digestion' },
    { key: 'reflux', label: 'Acid reflux (GERD)', group: 'Digestion' },
    { key: 'ibs', label: 'Irritable bowel syndrome', group: 'Digestion' },
    { key: 'ibd', label: "Crohn's or ulcerative colitis", group: 'Digestion' },
    { key: 'kidney_disease', label: 'Kidney disease', group: 'Kidneys and liver' },
    { key: 'kidney_stones', label: 'Kidney stones', group: 'Kidneys and liver' },
    { key: 'fatty_liver', label: 'Fatty liver', group: 'Kidneys and liver' },
    { key: 'liver_disease', label: 'Liver disease (cirrhosis, hepatitis)', group: 'Kidneys and liver' },
    { key: 'migraine', label: 'Migraine', group: 'Other' },
    { key: 'weakened_immunity', label: 'Weakened immune system', group: 'Other', hint: 'Chemotherapy, a transplant, HIV, or medicines that lower immunity' },
    { key: 'blood_thinners', label: 'Taking warfarin (blood thinner)', group: 'Medicines' },
    { key: 'maoi', label: 'Taking an MAOI antidepressant', group: 'Medicines' },
    { key: 'grapefruit_meds', label: 'Taking a medicine that reacts with grapefruit', group: 'Medicines', hint: 'Some statins, blood pressure and heart medicines; ask your pharmacist' },
    { key: 'pregnancy', label: 'Pregnancy', group: 'Life stages' },
    { key: 'breastfeeding', label: 'Breastfeeding', group: 'Life stages' },
] as const satisfies readonly NeedOption[];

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
    /** Conditions looked up at the National Library of Medicine, with the foods the person chose (when visible). */
    custom?: CustomCondition[];
}

/** A looked-up condition Veldrune has no built-in rules for (person_health.custom). */
export interface CustomCondition {
    name: string;
    /** ICD-10-CM code, when it came from the lookup. */
    code?: string | null;
    rules: { tag: Tag; severity: 'avoid' | 'limit' | 'watch' }[];
}

// ---------- What's in an ingredient ----------

export type Tag =
    | 'meat' | 'poultry' | 'pork' | 'fish' | 'shellfish' | 'gelatin' | 'honey'
    | 'dairy' | 'egg' | 'gluten' | 'wheat' | 'peanut' | 'tree_nut' | 'soy' | 'sesame' | 'alcohol'
    | 'high_sodium' | 'added_sugar' | 'refined_carb' | 'sat_fat' | 'oxalate' | 'purine'
    | 'vitamin_k' | 'high_fodmap' | 'reflux' | 'potassium' | 'phosphorus' | 'pregnancy_risk' | 'cranberry'
    | 'beef' | 'red_meat' | 'allium' | 'root_veg' | 'nightshade' | 'caffeine' | 'grain' | 'legume'
    | 'sulfite' | 'corn' | 'mustard' | 'celery' | 'lupin' | 'coconut' | 'buckwheat'
    | 'histamine' | 'tyramine' | 'grapefruit' | 'high_fructose' | 'aspartame' | 'food_safety' | 'high_mercury';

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
        except: ['almond flour', 'coconut flour', 'rice flour', 'gluten-free', 'gluten free', 'corn tortilla', 'rice noodle', 'glass noodle', 'buckwheat', 'tamari', 'cornbread', 'corn flour', 'cassava flour', 'oat flour', 'chickpea flour', 'tapioca flour', 'rolled', 'roll of', 'bunch'],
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
    // Too much vitamin A
    { tag: 'pregnancy_risk', words: ['liver', 'pâté', 'pate', 'cod liver oil'] },
    // Listeria and other germs that cooking would kill
    { tag: 'food_safety', words: ['raw egg', 'unpasteurized', 'raw milk', 'brie', 'camembert', 'blue cheese', 'gorgonzola', 'queso fresco', 'deli meat', 'lunch meat', 'sushi', 'sashimi', 'raw fish', 'raw oyster', 'ceviche', 'tartare', 'carpaccio', 'smoked salmon', 'lox', 'sprout', 'pâté', 'pate'] },
    { tag: 'high_mercury', words: ['swordfish', 'shark', 'king mackerel', 'tilefish', 'bigeye tuna', 'marlin', 'orange roughy'] },
    { tag: 'cranberry', words: ['cranberr'] },
    { tag: 'beef', words: ['beef', 'steak', 'ribeye', 'rib eye', 'sirloin', 'filet mignon', 'flank', 'chuck', 'tri-tip', 'prime rib', 'pot roast', 'brisket', 'short rib', 'veal', 'oxtail', 'corned beef', 'pastrami', 'hamburger', 'ground beef'], except: ['hamburger bun', 'beefsteak tomato', 'vegan', 'plant-based'] },
    { tag: 'red_meat', words: ['lamb', 'mutton', 'venison', 'bison', 'goat meat', 'elk'] },
    { tag: 'allium', words: ['onion', 'garlic', 'leek', 'shallot', 'scallion', 'green onion', 'spring onion', 'chive', 'ramp'] },
    { tag: 'root_veg', words: ['potato', 'sweet potato', 'carrot', 'beet', 'radish', 'turnip', 'parsnip', 'rutabaga', 'yam', 'ginger', 'turmeric', 'celeriac', 'jicama', 'cassava', 'taro', 'onion', 'garlic', 'shallot', 'leek'] },
    { tag: 'nightshade', words: ['tomato', 'potato', 'eggplant', 'bell pepper', 'red pepper', 'green pepper', 'yellow pepper', 'jalapeño', 'jalapeno', 'chili', 'chile', 'cayenne', 'paprika', 'pimento', 'poblano', 'serrano', 'habanero', 'chipotle', 'red pepper flakes', 'goji', 'tomatillo', 'hot sauce', 'sriracha', 'salsa', 'ketchup'], except: ['sweet potato', 'black pepper', 'white pepper', 'peppercorn'] },
    { tag: 'caffeine', words: ['coffee', 'espresso', 'black tea', 'green tea', 'tea', 'matcha', 'cola', 'yerba mate', 'energy drink'], except: ['decaf', 'herbal tea', 'chamomile', 'rooibos', 'peppermint tea', 'teaspoon', 'tea towel'] },
    { tag: 'grain', words: ['flour', 'bread', 'breadcrumb', 'panko', 'pasta', 'spaghetti', 'macaroni', 'noodle', 'rice', 'oat', 'corn', 'cornmeal', 'polenta', 'grits', 'quinoa', 'barley', 'rye', 'wheat', 'couscous', 'bulgur', 'farro', 'tortilla', 'cracker', 'cereal', 'granola', 'millet', 'sorghum', 'orzo', 'pita', 'bun', 'biscuit', 'buckwheat'], except: ['almond flour', 'coconut flour', 'cassava flour', 'tapioca flour', 'cauliflower rice', 'peppercorn', 'corned beef', 'cornish hen', 'rice vinegar', 'bunch'] },
    { tag: 'legume', words: ['bean', 'lentil', 'chickpea', 'garbanzo', 'peas', 'split pea', 'black-eyed pea', 'soy', 'tofu', 'tempeh', 'edamame', 'hummus', 'peanut', 'miso', 'dal', 'dhal'], except: ['green bean', 'vanilla bean', 'coffee bean', 'jelly bean', 'cocoa bean', 'snap pea', 'snow pea', 'sugar snap'] },
    { tag: 'sulfite', words: ['wine', 'dried apricot', 'dried fruit', 'golden raisin', 'raisin', 'molasses', 'maraschino', 'sulfite', 'sulphite', 'cider', 'beer', 'bottled lemon juice', 'dried mango'], except: ['non-alcoholic', 'sulfite-free'] },
    { tag: 'corn', words: ['corn', 'cornstarch', 'cornmeal', 'cornflour', 'polenta', 'grits', 'masa', 'hominy', 'popcorn', 'corn syrup', 'tortilla chip'], except: ['corned beef', 'cornish hen', 'flour tortilla'] },
    { tag: 'mustard', words: ['mustard', 'dijon'], except: ['mustard green'] },
    { tag: 'celery', words: ['celery', 'celeriac'] },
    { tag: 'lupin', words: ['lupin', 'lupini'] },
    { tag: 'coconut', words: ['coconut'] },
    { tag: 'buckwheat', words: ['buckwheat', 'soba', 'kasha'] },
    { tag: 'histamine', words: ['parmesan', 'cheddar', 'gouda', 'blue cheese', 'aged', 'wine', 'beer', 'sauerkraut', 'kimchi', 'soy sauce', 'miso', 'vinegar', 'salami', 'pepperoni', 'prosciutto', 'cured', 'smoked salmon', 'smoked fish', 'anchov', 'canned tuna', 'spinach', 'tomato', 'avocado', 'eggplant', 'kombucha', 'fish sauce'] },
    { tag: 'tyramine', words: ['parmesan', 'cheddar', 'gouda', 'blue cheese', 'gorgonzola', 'brie', 'camembert', 'swiss cheese', 'aged', 'salami', 'pepperoni', 'prosciutto', 'cured', 'soy sauce', 'miso', 'fish sauce', 'sauerkraut', 'kimchi', 'tap beer', 'draft beer', 'fava', 'broad bean', 'yeast extract', 'marmite', 'vegemite', 'tempeh'] },
    { tag: 'grapefruit', words: ['grapefruit', 'pomelo', 'seville orange'] },
    { tag: 'high_fructose', words: ['honey', 'agave', 'apple', 'pear', 'mango', 'watermelon', 'corn syrup', 'dried fruit', 'fruit juice', 'apple juice', 'date', 'fig'], except: ['apple cider vinegar', 'pearl', 'pineapple'] },
    { tag: 'aspartame', words: ['aspartame', 'diet soda', 'diet cola', 'nutrasweet'] },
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
    ['decaf', ['caffeine']],
    ['caffeine-free', ['caffeine']],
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
    // Gluten includes all wheat; red meat includes beef and pork
    if (tags.has('wheat')) tags.add('gluten');
    if (tags.has('beef') || tags.has('pork')) tags.add('red_meat');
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
    phosphorus: 'phosphorus', pregnancy_risk: 'too much vitamin A for pregnancy', cranberry: 'cranberry',
    beef: 'beef', red_meat: 'red meat', allium: 'onion or garlic', root_veg: 'root vegetables', nightshade: 'nightshades', caffeine: 'caffeine',
    grain: 'grains', legume: 'beans, peas or lentils', sulfite: 'sulfites', corn: 'corn', mustard: 'mustard', celery: 'celery', lupin: 'lupin',
    coconut: 'coconut', buckwheat: 'buckwheat', histamine: 'high-histamine foods', tyramine: 'high-tyramine foods', grapefruit: 'grapefruit',
    high_fructose: 'high-fructose foods', aspartame: 'aspartame', food_safety: 'a raw or unpasteurized food', high_mercury: 'high-mercury fish',
};

/** Foods a person can choose for a looked-up condition, in the order shown. */
export const CHOOSABLE_TAGS: Tag[] = [
    'added_sugar', 'refined_carb', 'high_sodium', 'sat_fat', 'alcohol', 'caffeine', 'gluten', 'dairy', 'egg', 'soy', 'peanut', 'tree_nut',
    'fish', 'shellfish', 'meat', 'red_meat', 'pork', 'poultry', 'grain', 'legume', 'corn', 'nightshade', 'allium', 'high_fodmap', 'high_fructose',
    'histamine', 'tyramine', 'purine', 'oxalate', 'potassium', 'phosphorus', 'vitamin_k', 'grapefruit', 'reflux', 'food_safety', 'high_mercury',
    'sulfite', 'aspartame', 'mustard', 'celery', 'sesame', 'coconut',
];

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
    lacto_vegetarian: (['meat', 'poultry', 'pork', 'fish', 'shellfish', 'gelatin', 'egg'] as Tag[]).map((tag) => ({ tag, severity: 'avoid', why: 'Lacto-vegetarian' })),
    ovo_vegetarian: (['meat', 'poultry', 'pork', 'fish', 'shellfish', 'gelatin', 'dairy'] as Tag[]).map((tag) => ({ tag, severity: 'avoid', why: 'Ovo-vegetarian' })),
    jain: (['meat', 'poultry', 'pork', 'fish', 'shellfish', 'gelatin', 'egg', 'honey', 'alcohol', 'root_veg', 'allium'] as Tag[]).map((tag) => ({ tag, severity: 'avoid', why: 'Jain' })),
    buddhist_vegetarian: (['meat', 'poultry', 'pork', 'fish', 'shellfish', 'gelatin', 'allium', 'alcohol'] as Tag[]).map((tag) => ({ tag, severity: 'avoid', why: 'Buddhist vegetarian' })),
    ital: [
        ...(['meat', 'poultry', 'pork', 'gelatin', 'alcohol'] as Tag[]).map((tag) => ({ tag, severity: 'avoid' as const, why: 'Ital' })),
        { tag: 'high_sodium', severity: 'limit', why: 'Ital' },
    ],
    no_beef: [{ tag: 'beef', severity: 'avoid', why: 'No beef' }],
    no_red_meat: [{ tag: 'red_meat', severity: 'avoid', why: 'No red meat' }],
    no_allium: [{ tag: 'allium', severity: 'avoid', why: 'No onion or garlic' }],
    keto: [
        { tag: 'added_sugar', severity: 'avoid', why: 'Keto' },
        { tag: 'refined_carb', severity: 'avoid', why: 'Keto' },
        { tag: 'grain', severity: 'limit', why: 'Keto' },
    ],
    paleo: (['grain', 'legume', 'dairy', 'added_sugar'] as Tag[]).map((tag) => ({ tag, severity: 'avoid', why: 'Paleo' })),
    mediterranean: [
        { tag: 'sat_fat', severity: 'watch', why: 'Mediterranean' },
        { tag: 'added_sugar', severity: 'watch', why: 'Mediterranean' },
    ],
    dash: [
        { tag: 'high_sodium', severity: 'limit', why: 'DASH' },
        { tag: 'sat_fat', severity: 'limit', why: 'DASH' },
        { tag: 'added_sugar', severity: 'watch', why: 'DASH' },
    ],
    low_fat: [{ tag: 'sat_fat', severity: 'limit', why: 'Low-fat' }],
    low_sugar: [{ tag: 'added_sugar', severity: 'limit', why: 'Low-sugar' }],
    no_caffeine: [{ tag: 'caffeine', severity: 'avoid', why: 'No caffeine' }],
    no_nightshades: [{ tag: 'nightshade', severity: 'avoid', why: 'No nightshades' }],
};

const ALLERGY_TAGS: Record<AllergyKey, Tag[]> = {
    milk: ['dairy'], egg: ['egg'], peanut: ['peanut'], tree_nut: ['tree_nut'], soy: ['soy'], wheat: ['wheat'], fish: ['fish'], shellfish: ['shellfish'],
    sesame: ['sesame'], mustard: ['mustard'], celery: ['celery'], lupin: ['lupin'], sulfites: ['sulfite'], corn: ['corn'], coconut: ['coconut'],
    buckwheat: ['buckwheat'], alpha_gal: ['red_meat', 'gelatin'],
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
        { tag: 'food_safety', severity: 'avoid', why: 'Pregnancy: risk of listeria from raw or unpasteurized food' },
        { tag: 'high_mercury', severity: 'avoid', why: 'Pregnancy: high in mercury' },
        { tag: 'pregnancy_risk', severity: 'avoid', why: 'Pregnancy: too much vitamin A' },
        { tag: 'alcohol', severity: 'avoid', why: 'Pregnancy: no amount of alcohol is known to be safe' },
    ],
    heart_disease: [
        { tag: 'sat_fat', severity: 'limit', why: 'Heart disease: saturated fat raises LDL' },
        { tag: 'high_sodium', severity: 'limit', why: 'Heart disease: salt raises blood pressure' },
    ],
    heart_failure: [
        { tag: 'high_sodium', severity: 'limit', why: 'Heart failure: salt makes the body hold fluid' },
        { tag: 'alcohol', severity: 'watch', why: 'Heart failure: alcohol weakens the heart muscle' },
    ],
    anemia: [{ tag: 'caffeine', severity: 'watch', why: 'Anemia: tea and coffee with meals lower iron absorption' }],
    pcos: [
        { tag: 'added_sugar', severity: 'limit', why: 'PCOS: added sugar spikes insulin' },
        { tag: 'refined_carb', severity: 'watch', why: 'PCOS: watch the portion of refined starch' },
    ],
    hypothyroidism: [{ tag: 'soy', severity: 'watch', why: 'Thyroid medicine: take it a few hours apart from soy' }],
    pku: [
        { tag: 'aspartame', severity: 'avoid', why: 'PKU: aspartame contains phenylalanine' },
        ...(['meat', 'poultry', 'pork', 'fish', 'shellfish', 'egg', 'dairy', 'soy', 'legume', 'peanut', 'tree_nut'] as Tag[]).map((tag) => ({
            tag,
            severity: 'limit' as const,
            why: "PKU: high in protein (follow your clinic's exchange list)",
        })),
    ],
    osteoporosis: [
        { tag: 'alcohol', severity: 'watch', why: 'Osteoporosis: alcohol weakens bone' },
        { tag: 'high_sodium', severity: 'watch', why: 'Osteoporosis: salt draws calcium out' },
    ],
    fructose_intolerance: [{ tag: 'high_fructose', severity: 'limit', why: 'Fructose intolerance (hereditary fructose intolerance needs strict avoidance)' }],
    histamine_intolerance: [
        { tag: 'histamine', severity: 'limit', why: 'Histamine intolerance: aged, fermented or cured' },
        { tag: 'alcohol', severity: 'limit', why: 'Histamine intolerance: alcohol releases histamine' },
    ],
    ibd: [
        { tag: 'alcohol', severity: 'watch', why: "Crohn's or colitis: a common trigger in a flare" },
        { tag: 'reflux', severity: 'watch', why: "Crohn's or colitis: spicy or acidic foods can trigger a flare" },
        { tag: 'high_fodmap', severity: 'watch', why: "Crohn's or colitis: high-FODMAP foods can cause symptoms" },
    ],
    fatty_liver: [
        { tag: 'alcohol', severity: 'avoid', why: 'Fatty liver: alcohol harms the liver' },
        { tag: 'added_sugar', severity: 'limit', why: 'Fatty liver: sugar, especially fructose, adds liver fat' },
        { tag: 'refined_carb', severity: 'watch', why: 'Fatty liver: watch refined starch' },
    ],
    liver_disease: [
        { tag: 'alcohol', severity: 'avoid', why: 'Liver disease: alcohol harms the liver' },
        { tag: 'high_sodium', severity: 'limit', why: 'Liver disease: salt makes the body hold fluid' },
        { tag: 'food_safety', severity: 'avoid', why: 'Liver disease: raw shellfish and fish can carry serious infections' },
    ],
    migraine: (['tyramine', 'caffeine', 'alcohol', 'aspartame'] as Tag[]).map((tag) => ({ tag, severity: 'watch', why: 'Migraine: a common trigger' })),
    weakened_immunity: [
        { tag: 'food_safety', severity: 'avoid', why: 'Weakened immunity: raw or unpasteurized foods can carry listeria and other germs' },
    ],
    maoi: [{ tag: 'tyramine', severity: 'avoid', why: 'MAOI: tyramine can raise blood pressure dangerously' }],
    grapefruit_meds: [{ tag: 'grapefruit', severity: 'avoid', why: 'Grapefruit changes how some medicines work' }],
    breastfeeding: [
        { tag: 'high_mercury', severity: 'avoid', why: 'Breastfeeding: high in mercury' },
        { tag: 'alcohol', severity: 'watch', why: 'Breastfeeding: wait about 2 hours a drink before nursing' },
        { tag: 'caffeine', severity: 'watch', why: 'Breastfeeding: up to about 2 cups of coffee a day' },
    ],
};

/** Plain words for a looked-up condition's choices. */
const SEVERITY_WORDS: Record<CustomCondition['rules'][number]['severity'], string> = { avoid: 'avoid', limit: 'limit', watch: 'watch' };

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
            for (const tag of ALLERGY_TAGS[a as AllergyKey] ?? []) if (tags.has(tag)) add(name, tag, 'allergy', `Allergy: ${TAG_LABELS[tag]}`);
        }
        for (const d of profile.diets) {
            for (const r of DIET_RULES[d as DietKey] ?? []) if (tags.has(r.tag)) add(name, r.tag, r.severity, `${r.why}: contains ${TAG_LABELS[r.tag]}`);
        }
        for (const c of profile.conditions) {
            for (const r of CONDITION_RULES[c as ConditionKey] ?? []) if (tags.has(r.tag)) add(name, r.tag, r.severity, r.why);
        }
        for (const custom of profile.custom ?? []) {
            for (const r of custom.rules) {
                if (tags.has(r.tag)) add(name, r.tag, r.severity, `${custom.name}: ${SEVERITY_WORDS[r.severity]} ${TAG_LABELS[r.tag] ?? r.tag}`);
            }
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
    for (const a of profile.allergies) for (const tag of ALLERGY_TAGS[a as AllergyKey] ?? []) tags.add(tag);
    for (const d of profile.diets) for (const r of DIET_RULES[d as DietKey] ?? []) tags.add(r.tag);
    for (const c of profile.conditions) for (const r of CONDITION_RULES[c as ConditionKey] ?? []) if (r.severity !== 'watch') tags.add(r.tag);
    for (const custom of profile.custom ?? []) for (const r of custom.rules) if (r.severity !== 'watch') tags.add(r.tag);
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
    heart_disease: ['okra', 'eggplant', 'green-beans', 'southern-peas', 'beet', 'spinach', 'kale', 'blueberry'].map((cropKey) => ({ cropKey, kind: 'helpful' as const, why: 'Fiber, potassium or nitrates, good for the heart' })),
    anemia: ['spinach', 'kale', 'collards', 'chard', 'southern-peas', 'green-beans', 'pepper', 'strawberry'].map((cropKey) => ({ cropKey, kind: 'helpful' as const, why: 'Iron, or vitamin C that helps absorb it' })),
    osteoporosis: ['kale', 'collards', 'bok-choy', 'broccoli', 'turnip', 'mustard-greens'].map((cropKey) => ({ cropKey, kind: 'helpful' as const, why: 'Calcium and vitamin K for bones' })),
    pcos: ['green-beans', 'okra', 'broccoli', 'cauliflower', 'kale', 'spinach', 'blueberry'].map((cropKey) => ({ cropKey, kind: 'helpful' as const, why: 'Low in starch and high in fiber' })),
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
