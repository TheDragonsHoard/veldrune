/**
 * What to eat next, from the person's own log (part 4 of the health build).
 *
 * Pure on purpose: no database import, so the tests load it. The caller passes
 * the week's entries, the person's diets and health, and the targets only when
 * the person has chosen to see them.
 *
 * House rules, from the safety policy (safety.ts) and the owner's decisions:
 *
 *   - It only ever suggests adding something. No line tells anyone to eat less,
 *     skip a meal or cut anything out.
 *   - It never invents a threshold. A protein or fiber gap exists only against a
 *     target the person set themselves; with no target, the maths uses facts
 *     about the log instead (a meal that went unlogged, a food that came back).
 *   - Anything that conflicts with a recorded allergy, avoid or condition is
 *     dropped before it is scored, so a suggestion can't be one that harms.
 */

import { DIET_OPTIONS, flagsFor, fitFor, type Profile } from '../rules';

export interface SuggestionValues {
    kcal: number | null;
    protein: number | null;
    fiber: number | null;
}

/** The fields this module needs from a logged entry (foodApi's LoggedEntry fits). */
export interface SuggestionEntry {
    day: string;
    meal: string;
    description: string;
    brand: string | null;
    amount: number;
    unit: string;
    source: string;
    fdcId: number | null;
    customFoodId: string | null;
    customRecipeId: string | null;
    values: SuggestionValues;
}

export interface SuggestionTargets {
    proteinG: number | null;
    fiberG: number | null;
}

export interface FoodSuggestion {
    /** description + unit, so the caller can find the row to log again. */
    key: string;
    description: string;
    amount: number;
    unit: string;
    meal: string;
    values: SuggestionValues;
    reasons: string[];
    score: number;
}

const MEALS = ['breakfast', 'lunch', 'dinner'] as const;

function keyOf(entry: Pick<SuggestionEntry, 'description' | 'unit'>): string {
    return `${entry.description.trim().toLowerCase()}|${entry.unit.trim().toLowerCase()}`;
}

/** The first diet's label, in the person's own words ("Vegan", "DASH"). */
function dietLabel(diets: string[]): string | null {
    const labels: string[] = [];
    for (const key of diets) {
        const found = DIET_OPTIONS.find((option) => option.key === key);
        if (found) labels.push(found.label);
    }
    if (labels.length === 0) return null;
    return labels.length === 1 ? labels[0] : `${labels[0]} and ${labels[1]}`;
}

/** Days logged, and the average of what was logged per logged day. */
export function weekAverages(entries: SuggestionEntry[]): {
    daysLogged: number;
    entries: number;
    perDay: SuggestionValues;
} {
    const days = new Set(entries.map((entry) => entry.day));
    const divisor = Math.max(days.size, 1);
    const average = (pick: (values: SuggestionValues) => number | null): number | null => {
        let total = 0;
        let seen = false;
        for (const entry of entries) {
            const value = pick(entry.values);
            if (value === null) continue;
            total += value;
            seen = true;
        }
        return seen ? total / divisor : null;
    };
    return {
        daysLogged: days.size,
        entries: entries.length,
        perDay: {
            kcal: average((values) => values.kcal),
            protein: average((values) => values.protein),
            fiber: average((values) => values.fiber),
        },
    };
}

/**
 * Up to `limit` foods worth having again, each with the one or two reasons it
 * came up. Empty until there is a week to read (three entries).
 */
export function suggestFoods(input: {
    entries: SuggestionEntry[];
    profile: Profile;
    /** Null when the person hid their targets: gaps are then read from the log alone. */
    targets?: SuggestionTargets | null;
    limit?: number;
}): FoodSuggestion[] {
    const { entries, profile } = input;
    const limit = input.limit ?? 2;
    if (entries.length < 3) return [];

    const targets = input.targets ?? null;
    const averages = weekAverages(entries);

    // The latest row for each food, since entries arrive oldest first
    const latest = new Map<string, SuggestionEntry>();
    const daysByFood = new Map<string, Set<string>>();
    const daysByMeal = new Map<string, Set<string>>();
    for (const entry of entries) {
        const key = keyOf(entry);
        latest.set(key, entry);
        const days = daysByFood.get(key) ?? new Set<string>();
        days.add(entry.day);
        daysByFood.set(key, days);

        const mealDays = daysByMeal.get(entry.meal) ?? new Set<string>();
        mealDays.add(entry.day);
        daysByMeal.set(entry.meal, mealDays);
    }

    // A protein or fiber gap, only against the person's own target
    const proteinGap = targets?.proteinG ? (averages.perDay.protein ?? 0) < targets.proteinG * 0.75 : false;
    const fiberGap = targets?.fiberG ? (averages.perDay.fiber ?? 0) < targets.fiberG * 0.75 : false;

    // A meal that went unlogged on half the days or more (a fact, not a judgement)
    const mealsMissed = new Set(
        MEALS.filter((meal) => averages.daysLogged >= 3 && (daysByMeal.get(meal)?.size ?? 0) * 2 < averages.daysLogged),
    );

    const diet = dietLabel(profile.diets);
    const suggestions: FoodSuggestion[] = [];

    for (const [key, entry] of latest) {
        // Anything that conflicts is dropped before it can score: an allergy or
        // an avoid is never suggested back to someone.
        if (fitFor(flagsFor(profile, [{ name: entry.description }])) === 'conflict') continue;

        const reasons: string[] = [];
        let score = 0;

        const protein = entry.values.protein;
        const fiber = entry.values.fiber;
        if (proteinGap && (protein ?? 0) >= 15) {
            score += 3;
            reasons.push(`${Math.round(protein ?? 0)} g of protein a serving`);
        }
        if (fiberGap && (fiber ?? 0) >= 4) {
            score += 3;
            reasons.push(`${Math.round(fiber ?? 0)} g of fiber a serving`);
        }

        if (mealsMissed.has(entry.meal as (typeof MEALS)[number])) {
            const logged = daysByMeal.get(entry.meal)?.size ?? 0;
            score += 2;
            reasons.push(`You logged ${entry.meal} on ${logged} of ${averages.daysLogged} days this week`);
        }

        const times = daysByFood.get(key)?.size ?? 0;
        if (times >= 2) {
            score += 1;
            reasons.push(`You logged it on ${times} days this week`);
        }

        if (score === 0) continue;

        // Only said once there is a real reason to show the food at all
        if (diet && flagsFor(profile, [{ name: entry.description }]).length === 0) {
            reasons.push(`Fits ${diet}`);
        }

        suggestions.push({
            key,
            description: entry.description,
            amount: entry.amount,
            unit: entry.unit,
            meal: entry.meal,
            values: entry.values,
            reasons,
            score,
        });
    }

    return suggestions.sort((a, b) => b.score - a.score || a.description.localeCompare(b.description)).slice(0, limit);
}

export interface SwapSuggestion {
    from: string;
    to: string;
    line: string;
    detail: string;
}

/**
 * Both halves of a swap have to be in the person's own log, so the difference
 * quoted is theirs and not a figure borrowed from a database.
 */
const SWAP_PAIRS: { from: string[]; to: string[] }[] = [
    { from: ['white rice'], to: ['brown rice'] },
    { from: ['white bread', 'white toast'], to: ['whole wheat bread', 'wholemeal bread'] },
    { from: ['white pasta', 'regular pasta'], to: ['whole wheat pasta', 'wholewheat pasta'] },
    { from: ['corn flakes', 'cornflakes'], to: ['oatmeal', 'oats', 'porridge'] },
    { from: ['white potato', 'mashed potato'], to: ['sweet potato'] },
];

/** One swap, when the log holds both foods with comparable amounts. */
export function swapSuggestion(entries: SuggestionEntry[], profile: Profile): SwapSuggestion | null {
    if (entries.length === 0) return null;
    const newestMatching = (names: string[]) =>
        [...entries].reverse().find((entry) => names.some((name) => entry.description.toLowerCase().includes(name)));

    for (const pair of SWAP_PAIRS) {
        const from = newestMatching(pair.from);
        const to = newestMatching(pair.to);
        if (!from || !to) continue;
        if (from.unit.trim().toLowerCase() !== to.unit.trim().toLowerCase()) continue;
        if (from.description.trim().toLowerCase() === to.description.trim().toLowerCase()) continue;
        if (fitFor(flagsFor(profile, [{ name: to.description }])) === 'conflict') continue;

        const gain = (to.values.fiber ?? 0) - (from.values.fiber ?? 0);
        if (gain < 1) continue;

        return {
            from: from.description,
            to: to.description,
            line: `Swap ${from.description} for ${to.description}: about ${Math.round(gain)} g more fiber`,
            detail: 'Both are in your log this week, so the figures are your own.',
        };
    }
    return null;
}
