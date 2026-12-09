/**
 * Food journal maths (health_nutrition_journal_phase79).
 *
 * Totals, meal groups, portion scaling, recipe maths and % Daily Value. Pure:
 * no database, no React, no network, so the tests load it. Every day comes from
 * lib/dates, never from toISOString().
 */
import { dayFromIso, localDay } from '../../../lib/dates';
import {
    JOURNAL_NUTRIENTS,
    NUTRIENT_LABELS,
    NUTRIENT_UNITS,
    type JournalNutrient,
} from '../../../../supabase/functions/_shared/fdcFood.ts';

export { JOURNAL_NUTRIENTS, NUTRIENT_LABELS, NUTRIENT_UNITS, type JournalNutrient };

/** A value per food, per 100 g or per portion. null means USDA had no figure. */
export type Values = Record<JournalNutrient, number | null>;

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack', 'other'] as const;
export type MealKey = (typeof MEALS)[number];

export const MEAL_LABELS: Record<MealKey, string> = {
    breakfast: 'Breakfast',
    lunch: 'Lunch',
    dinner: 'Dinner',
    snack: 'Snack',
    other: 'Other',
};

/** The meals a day always offers a way to add to. */
export const MAIN_MEALS: MealKey[] = ['breakfast', 'lunch', 'dinner', 'snack'];

/**
 * FDA Daily Values for adults and children 4 and over (the 2,000-calorie
 * reference on a food label). Total sugars have none; only added sugars do.
 */
export const DAILY_VALUES: Record<JournalNutrient, number | null> = {
    kcal: 2000,
    protein: 50,
    carbs: 275,
    fat: 78,
    fiber: 28,
    sugar: null,
    satFat: 20,
    cholesterol: 300,
    sodium: 2300,
    potassium: 4700,
    calcium: 1300,
    iron: 18,
    vitaminC: 90,
    vitaminA: 900,
    vitaminD: 20,
};

export function emptyValues(): Values {
    const out = {} as Values;
    for (const key of JOURNAL_NUTRIENTS) out[key] = null;
    return out;
}

export function zeroTotals(): Record<JournalNutrient, number> {
    const out = {} as Record<JournalNutrient, number>;
    for (const key of JOURNAL_NUTRIENTS) out[key] = 0;
    return out;
}

function round(value: number): number {
    return Math.round(value * 100) / 100;
}

export interface EntryLike {
    meal: MealKey;
    mealLabel?: string | null;
    values: Values;
}

export interface Totals {
    totals: Record<JournalNutrient, number>;
    /**
     * Nutrients at least one entry had no figure for, so the total is a floor
     * rather than a fact. The day view says so instead of pretending.
     */
    partial: JournalNutrient[];
}

/** Everything logged, added up. A missing figure adds nothing and is reported. */
export function totalEntries(entries: EntryLike[]): Totals {
    const totals = zeroTotals();
    const partial = new Set<JournalNutrient>();
    for (const entry of entries) {
        for (const key of JOURNAL_NUTRIENTS) {
            const value = entry.values[key];
            if (value === null || value === undefined) partial.add(key);
            else totals[key] = round(totals[key] + value);
        }
    }
    return { totals, partial: JOURNAL_NUTRIENTS.filter((key) => partial.has(key)) };
}

export interface MealGroup<E extends EntryLike> {
    meal: MealKey;
    label: string;
    entries: E[];
    totals: Totals;
}

/** Entries grouped by meal, in the order a day happens, empty meals included. */
export function groupByMeal<E extends EntryLike>(entries: E[]): MealGroup<E>[] {
    return MEALS.map((meal) => {
        const mine = entries.filter((entry) => entry.meal === meal);
        const custom = mine.find((entry) => entry.mealLabel?.trim())?.mealLabel?.trim();
        return {
            meal,
            label: meal === 'other' && custom ? custom : MEAL_LABELS[meal],
            entries: mine,
            totals: totalEntries(mine),
        };
    });
}

/** "1 cup", "1.5 servings": the amount as it was logged, without a trailing .0 */
export function describeAmount(amount: number, unit: string): string {
    const shown = Number.isInteger(amount) ? String(amount) : String(Math.round(amount * 100) / 100);
    const label = unit.trim() || 'serving';
    return `${shown} ${label}`;
}

/** "Oatmeal · 1 cup · 389 kcal", the line under a food's name. */
export function entrySummary(entry: EntryLike & { description: string; amount: number; unit: string }): string {
    const kcal = entry.values.kcal;
    const energy = kcal === null ? 'calories not counted' : `${Math.round(kcal).toLocaleString('en-US')} kcal`;
    return `${entry.description} · ${describeAmount(entry.amount, entry.unit)} · ${energy}`;
}

/** "389", "1,240": a figure with its unit, or an honest dash. */
export function formatValue(nutrient: JournalNutrient, value: number | null | undefined): string {
    if (value === null || value === undefined) return '—';
    const unit = NUTRIENT_UNITS[nutrient];
    // Whole numbers for energy and the milligram panels, one decimal for grams
    const rounded =
        nutrient === 'kcal' || nutrient === 'sodium' || nutrient === 'potassium' || nutrient === 'calcium' || nutrient === 'cholesterol'
            ? Math.round(value)
            : Math.round(value * 10) / 10;
    return `${rounded.toLocaleString('en-US')}${unit ? ` ${unit}` : ''}`;
}

/** The share of a Daily Value, or null when the nutrient has none. */
export function percentDV(nutrient: JournalNutrient, value: number | null | undefined): number | null {
    const dv = DAILY_VALUES[nutrient];
    if (!dv || value === null || value === undefined) return null;
    return Math.round((value / dv) * 100);
}

/** A portion's values, scaled from the per-100 g figures. */
export function scalePer100(per100: Values, grams: number): Values {
    const factor = grams / 100;
    const out = emptyValues();
    for (const key of JOURNAL_NUTRIENTS) {
        const value = per100[key];
        out[key] = value === null ? null : round(value * factor);
    }
    return out;
}

/** A custom food's values per 100 g, from its serving, when the grams are known. */
export function per100FromServing(perServing: Values, gramsPerServing: number | null): Values {
    if (!gramsPerServing || gramsPerServing <= 0) return emptyValues();
    const factor = 100 / gramsPerServing;
    const out = emptyValues();
    for (const key of JOURNAL_NUTRIENTS) {
        const value = perServing[key];
        out[key] = value === null ? null : round(value * factor);
    }
    return out;
}

/** Values multiplied by how many servings were eaten. */
export function scaleServings(perServing: Values, servings: number): Values {
    const out = emptyValues();
    for (const key of JOURNAL_NUTRIENTS) {
        const value = perServing[key];
        out[key] = value === null ? null : round(value * servings);
    }
    return out;
}

export interface RecipeIngredient {
    name: string;
    grams: number;
    /** Values per 100 g. */
    per100: Values;
}

/**
 * A recipe's nutrition per serving, from its ingredients. An ingredient with
 * no figure for a nutrient makes that nutrient unknown for the whole recipe
 * rather than quietly zero.
 */
export function recipePerServing(ingredients: RecipeIngredient[], servings: number): Values {
    const out = emptyValues();
    if (!(servings > 0)) return out;
    for (const key of JOURNAL_NUTRIENTS) {
        let sum = 0;
        let known = true;
        for (const ingredient of ingredients) {
            const value = ingredient.per100[key];
            if (value === null) {
                known = false;
                break;
            }
            sum += (value * ingredient.grams) / 100;
        }
        out[key] = known ? round(sum / servings) : null;
    }
    return out;
}

/** The Sunday that starts this day's week, matching the calendar and the meal plan. */
export function weekStart(day: string): string {
    const date = dayFromIso(day) ?? new Date();
    date.setDate(date.getDate() - date.getDay());
    return localDay(date);
}

/** The seven days of the week starting at `start`. */
export function weekDays(start: string): string[] {
    const date = dayFromIso(start) ?? new Date();
    return Array.from({ length: 7 }, (_, index) => {
        const day = new Date(date);
        day.setDate(date.getDate() + index);
        return localDay(day);
    });
}

/** A day's own date, shifted by whole days (for Previous and Next). */
export function shiftDay(day: string, by: number): string {
    const date = dayFromIso(day) ?? new Date();
    date.setDate(date.getDate() + by);
    return localDay(date);
}

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', day: 'numeric' });

/** "Mon 8", for a week column. */
export function dayLabel(day: string): string {
    const date = dayFromIso(day);
    return date ? WEEKDAY.format(date) : day;
}

const LONG_DAY = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

/** "Tuesday, December 9" */
export function longDayLabel(day: string): string {
    const date = dayFromIso(day);
    return date ? LONG_DAY.format(date) : day;
}

/** How full a target is, as a number a bar can use; null when there is no target. */
export function targetPercent(value: number, target: number | null | undefined): number | null {
    if (!target || target <= 0) return null;
    return Math.round((value / target) * 100);
}

/** The week's daily average, over the days that had anything logged. */
export function averageOverLoggedDays(days: { totals: Record<JournalNutrient, number>; logged: boolean }[]): Record<JournalNutrient, number> {
    const logged = days.filter((day) => day.logged);
    const out = zeroTotals();
    if (logged.length === 0) return out;
    for (const key of JOURNAL_NUTRIENTS) {
        out[key] = round(logged.reduce((sum, day) => sum + day.totals[key], 0) / logged.length);
    }
    return out;
}

/** A target field the app offers, or null. Keeps 0 and blanks apart. */
export function readTarget(value: string): number | null {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const number = Number(trimmed);
    return Number.isFinite(number) && number >= 0 ? number : null;
}
