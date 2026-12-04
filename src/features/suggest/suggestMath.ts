import type { Profile } from '../health/rules';
import { recipeFit, type RecipeFit } from '../health/tailor';
import { gramsOf, matchFood, nameKey, recipeNutrition, type Food, type NamedFood, type Nutrition } from '../nutrition/nutritionMath';
import { itemKey } from '../shopping/deals/dealMath';

/**
 * Recipe suggestions (owner, Dec 3, 2026): recipes that suit everyone eating,
 * ranked by cost per serving, what's already in the pantry (expiring first),
 * nutrition, and what's on sale or ready in the garden. No database import, so
 * tests load it; suggestApi.ts gathers the inputs.
 */

export type MealKind = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface Candidate {
    /** 'book:<id>' or 'library:<id>'. */
    key: string;
    source: 'book' | 'library';
    id: string;
    title: string;
    course: string | null;
    servings: number | null;
    /** Library recipes don't say how many they serve; four is assumed. */
    servingsAssumed: boolean;
    ingredients: { name: string; quantity: string | null }[];
    photoUrl: string | null;
}

export interface PricePoint {
    quantity: string | null;
    cents: number;
}

export interface SaleItem {
    itemKey: string;
    name: string;
    saleCents: number;
    regularCents: number | null;
    store: string | null;
}

export interface PantryStock {
    name: string;
    quantity: number;
    expiresOn: string | null;
}

export interface SuggestContext {
    foods: NamedFood[];
    matches: Map<string, Food | null>;
    /** Typical cents per 100 g by built-in food key. */
    typical: Record<string, number>;
    pantry: PantryStock[];
    /** The household's latest price for each item key. */
    prices: Map<string, PricePoint>;
    sales: SaleItem[];
    /** Crops ready to pick now, by name ("Kale"). */
    harvest: string[];
    eating: Profile[];
    /** Book recipes planned recently or this week, to vary the menu. */
    recent: Set<string>;
    today: string;
}

export interface Suggestion {
    candidate: Candidate;
    fit: RecipeFit;
    perServing: Nutrition | null;
    /** Cents per serving for what isn't in the pantry; null when too little could be priced. */
    costPerServing: number | null;
    /** Some of the cost is from typical prices rather than the household's own. */
    costEstimated: boolean;
    fromPantry: string[];
    expiring: string[];
    onSale: SaleItem[];
    fromGarden: string[];
    /** Ingredients neither in the pantry nor ready in the garden (staples like salt and oil aren't listed). */
    missing: string[];
    score: number;
    reasons: string[];
}

/** Courses that suit each meal. Book recipes with no course count as mains. */
const COURSES_FOR: Record<MealKind, (string | null)[]> = {
    breakfast: ['breakfast', 'bread'],
    lunch: ['main_course', 'soup_salad', null],
    dinner: ['main_course', 'soup_salad', null],
    snack: ['snack', 'appetizer', 'dessert'],
};

export function suitsMeal(candidate: Candidate, meal: MealKind): boolean {
    return COURSES_FOR[meal].includes(candidate.course);
}

/** Things nearly every kitchen has: they count as covered but aren't worth mentioning. */
const STAPLES = new Set(['salt', 'kosher_salt', 'black_pepper', 'vegetable_oil', 'olive_oil']);
const WATER = /^((ice|hot|cold|warm|boiling|lukewarm)\s+)?water\b/;
const EXPIRING_DAYS = 5;

function foodFor(name: string, ctx: Pick<SuggestContext, 'foods' | 'matches'>): Food | null {
    const key = nameKey(name);
    if (ctx.matches.has(key)) return ctx.matches.get(key) ?? null;
    return matchFood(name, ctx.foods);
}

/** Every key an ingredient might be filed under: its own name, and its built-in food's names. */
function keysFor(name: string, food: Food | null, foods: NamedFood[]): string[] {
    const keys = [itemKey(name)];
    const named = food ? foods.find((f) => f.key === food.key) : undefined;
    for (const n of named?.names ?? []) keys.push(itemKey(n));
    return [...new Set(keys)];
}

function daysUntil(from: string, to: string): number {
    return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function wordIn(text: string, word: string): boolean {
    const w = word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z])${w}(s|es)?($|[^a-z])`).test(text.toLowerCase());
}

function list(names: string[]): string {
    const lower = names.map((n) => n.toLowerCase());
    if (lower.length <= 1) return lower.join('');
    return `${lower.slice(0, -1).join(', ')} and ${lower[lower.length - 1]}`;
}

export function formatCents(cents: number): string {
    return `$${(cents / 100).toFixed(2)}`;
}

/** Scores one recipe; null when it doesn't suit someone eating. */
export function suggest(candidate: Candidate, ctx: SuggestContext): Suggestion | null {
    const servings = candidate.servings && candidate.servings > 0 ? candidate.servings : null;
    const nutrition = recipeNutrition(candidate.ingredients, servings, ctx.foods, ctx.matches);
    const perServing = servings && nutrition.counted > 0 ? nutrition.perServing : null;
    const fit = recipeFit(ctx.eating, candidate.ingredients, perServing);
    if (fit === 'conflict') return null;

    // Pantry items in stock, by every key they go by
    const stock = new Map<string, PantryStock>();
    for (const item of ctx.pantry) {
        if (item.quantity <= 0) continue;
        const food = foodFor(item.name, ctx);
        for (const k of keysFor(item.name, food, ctx.foods)) if (!stock.has(k)) stock.set(k, item);
    }

    const fromPantry: string[] = [];
    const expiring: string[] = [];
    const onSale: SaleItem[] = [];
    const fromGarden: string[] = [];
    const missing: string[] = [];
    let cost = 0;
    let toBuy = 0;
    let priced = 0;
    let estimated = false;
    let nonStaples = 0;
    let covered = 0;

    for (const ing of candidate.ingredients) {
        if (WATER.test(nameKey(ing.name))) continue;
        const food = foodFor(ing.name, ctx);
        const staple = food ? STAPLES.has(food.key) : false;
        if (!staple) nonStaples += 1;
        const keys = keysFor(ing.name, food, ctx.foods);

        const inStock = keys.map((k) => stock.get(k)).find(Boolean);
        if (inStock) {
            if (!staple) {
                covered += 1;
                fromPantry.push(ing.name);
                if (inStock.expiresOn) {
                    const days = daysUntil(ctx.today, inStock.expiresOn);
                    if (days >= 0 && days <= EXPIRING_DAYS) expiring.push(ing.name);
                }
            }
            continue;
        }

        const crop = ctx.harvest.find((c) => wordIn(ing.name, c));
        if (crop) {
            if (!staple) covered += 1;
            fromGarden.push(crop);
            continue;
        }

        // To buy: the portion the recipe uses, at the household's price, else a typical one
        toBuy += 1;
        if (!staple) missing.push(ing.name);
        const sale = ctx.sales.find((s) => keys.includes(s.itemKey));
        if (sale) onSale.push(sale);
        if (!food) continue;
        const needed = gramsOf(ing.quantity || ing.name, food);
        if ('problem' in needed) {
            // "Salt to taste" and the like cost next to nothing
            if (needed.problem === 'no amount' && staple) priced += 1;
            continue;
        }
        let perGram: number | null = null;
        const own = keys.map((k) => ctx.prices.get(k)).find(Boolean);
        if (own) {
            const had = gramsOf(own.quantity || '1', food);
            if (!('problem' in had) && had.grams > 0) perGram = own.cents / had.grams;
        }
        if (perGram === null && ctx.typical[food.key] !== undefined) {
            perGram = ctx.typical[food.key] / 100;
            estimated = true;
        }
        if (perGram === null) continue;
        if (sale?.regularCents && sale.regularCents > sale.saleCents) perGram *= sale.saleCents / sale.regularCents;
        cost += perGram * needed.grams;
        priced += 1;
    }

    const servingsForCost = servings ?? 4;
    const costPerServing = toBuy === 0 ? 0 : priced / toBuy >= 0.6 ? Math.round(cost / servingsForCost) : null;

    // Each part scores 0 to 1
    const costScore = costPerServing === null ? 0.4 : Math.max(0, Math.min(1, 1 - (costPerServing - 100) / 600));
    const pantryScore = Math.min(1, (nonStaples ? covered / nonStaples : 0) + Math.min(0.3, expiring.length * 0.15));
    const nutritionScore = perServing ? healthScore(perServing) : 0.4;
    const extraScore = Math.min(1, 0.4 * new Set(onSale.map((s) => s.itemKey)).size + 0.4 * new Set(fromGarden).size);
    let score = 0.3 * costScore + 0.25 * pantryScore + 0.3 * nutritionScore + 0.15 * extraScore;
    if (fit === 'caution') score -= 0.1;
    if (fit === 'swaps') score -= 0.2;
    if (candidate.source === 'book' && ctx.recent.has(candidate.id)) score -= 0.5;

    const reasons: string[] = [];
    if (costPerServing !== null) {
        reasons.push(costPerServing === 0 ? 'Nothing to buy' : `${estimated ? 'About ' : ''}${formatCents(costPerServing)} a serving${candidate.servingsAssumed ? ' (if it serves 4)' : ''}`);
    }
    if (expiring.length) reasons.push(`Uses up ${list(expiring)} before it expires`);
    else if (fromPantry.length) reasons.push(`Uses ${list(fromPantry.slice(0, 3))}${fromPantry.length > 3 ? ` and ${fromPantry.length - 3} more` : ''} from the pantry`);
    if (fromGarden.length) reasons.push(`${list([...new Set(fromGarden)])} from the garden`);
    if (onSale.length) {
        const s = onSale[0];
        reasons.push(`${s.name} on sale${s.store ? ` at ${s.store}` : ''}`);
    }
    if (perServing) reasons.push(...healthNotes(perServing));
    if (fit === 'caution') reasons.push('Go easy');
    if (fit === 'swaps') reasons.push('Fits with swaps');

    return {
        candidate,
        fit,
        perServing,
        costPerServing,
        costEstimated: estimated,
        fromPantry,
        expiring,
        onSale,
        fromGarden,
        missing,
        score: Math.round(score * 1000) / 1000,
        reasons,
    };
}

/** Fiber and protein up; sodium, saturated fat and sugar past a meal's share down. */
export function healthScore(n: Nutrition): number {
    let s = 0.5;
    s += Math.min(n.fiber / 8, 1) * 0.2;
    s += Math.min(n.protein / 30, 1) * 0.15;
    s -= Math.max(0, Math.min(1, (n.sodium - 600) / 1200)) * 0.25;
    s -= Math.max(0, Math.min(1, (n.satFat - 6) / 10)) * 0.2;
    s -= Math.max(0, Math.min(1, (n.sugar - 25) / 30)) * 0.1;
    return Math.max(0, Math.min(1, s));
}

function healthNotes(n: Nutrition): string[] {
    const notes: string[] = [];
    if (n.fiber >= 6) notes.push('High in fiber');
    if (n.protein >= 25) notes.push('Good protein');
    if (n.sodium >= 100 && n.sodium < 480) notes.push('Lower in sodium');
    return notes.slice(0, 2);
}

/** All candidates that suit the people eating, best first. */
export function rankSuggestions(candidates: Candidate[], ctx: SuggestContext, meal?: MealKind): Suggestion[] {
    return candidates
        .filter((c) => !meal || suitsMeal(c, meal))
        .map((c) => suggest(c, ctx))
        .filter((s): s is Suggestion => s !== null)
        .sort((a, b) => b.score - a.score || a.candidate.title.localeCompare(b.candidate.title));
}

/**
 * What can be made right now: recipes missing at most maxMissing ingredients
 * (presence in the pantry or garden; amounts are checked on the recipe page),
 * with nothing missing first, then fewest missing, then whatever uses up
 * expiring food, then the usual score. Recipes with no ingredients are left out.
 */
export function cookableNow(suggestions: Suggestion[], maxMissing: number): Suggestion[] {
    return suggestions
        .filter((s) => s.candidate.ingredients.length > 0 && s.missing.length <= maxMissing)
        .sort(
            (a, b) =>
                a.missing.length - b.missing.length ||
                b.expiring.length - a.expiring.length ||
                b.fromPantry.length + b.fromGarden.length - (a.fromPantry.length + a.fromGarden.length) ||
                b.score - a.score ||
                a.candidate.title.localeCompare(b.candidate.title),
        );
}

/**
 * Fills empty meal slots from the book, best first, never suggesting a recipe
 * twice. Recipes not yet planned come first; when the book runs out, ones
 * already planned this week are used again (a small book still gets a week).
 * Library recipes are left out: they're saved (and checked) first.
 */
export function fillSlots(
    slots: { day: string; meal: MealKind }[],
    ranked: Record<MealKind, Suggestion[]>,
    alreadyPlanned: Set<string>,
): { day: string; meal: MealKind; suggestion: Suggestion }[] {
    const used = new Set<string>();
    const out: { day: string; meal: MealKind; suggestion: Suggestion }[] = [];
    for (const slot of slots) {
        const open = ranked[slot.meal].filter((s) => s.candidate.source === 'book' && !used.has(s.candidate.id));
        const pick = open.find((s) => !alreadyPlanned.has(s.candidate.id)) ?? open[0];
        if (!pick) continue;
        used.add(pick.candidate.id);
        out.push({ ...slot, suggestion: pick });
    }
    return out;
}
