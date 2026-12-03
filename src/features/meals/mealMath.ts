/**
 * Meal planning rules with no database import, so tests can load them: weeks,
 * which meals a day plans, and which recipes a week needs from the shops.
 */

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type Meal = (typeof MEALS)[number];

export const MEAL_LABELS: Record<Meal, string> = {
    breakfast: 'Breakfast',
    lunch: 'Lunch',
    dinner: 'Dinner',
    snack: 'Snack',
};

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Which weekdays (0 = Sunday) each meal is planned on. */
export type MealSlots = Record<Meal, number[]>;

/** With nothing chosen yet: dinner every day. */
export const DEFAULT_SLOTS: MealSlots = { breakfast: [], lunch: [], dinner: [0, 1, 2, 3, 4, 5, 6], snack: [] };

export interface PlannedMeal {
    id: string;
    day: string;
    meal: Meal;
    recipe_id: string | null;
    title: string;
    notes: string | null;
    created_at: string;
}

function parse(iso: string): Date {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
}

export function toIso(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function addDays(iso: string, days: number): string {
    const date = parse(iso);
    date.setDate(date.getDate() + days);
    return toIso(date);
}

export function weekdayOf(iso: string): number {
    return parse(iso).getDay();
}

/** The Sunday that starts the week holding this day, like the calendar. */
export function weekStart(iso: string): string {
    return addDays(iso, -weekdayOf(iso));
}

export function weekDays(start: string): string[] {
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Reads a ?week= value, falling back to this week for anything malformed. */
export function weekFromParam(value: string | null, today: string): string {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parse(value).getTime())) return weekStart(value);
    return weekStart(today);
}

/** "Wed, Dec 2" */
export function formatDay(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** "Nov 29 – Dec 5" */
export function weekLabel(start: string): string {
    const fmt = (iso: string) => parse(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return `${fmt(start)} – ${fmt(addDays(start, 6))}`;
}

/** Saved slot rows to a full map; no rows at all means the default (dinner daily). */
export function slotsFromRows(rows: { meal: string; weekdays: number[] }[]): MealSlots {
    if (rows.length === 0) return DEFAULT_SLOTS;
    const slots: MealSlots = { breakfast: [], lunch: [], dinner: [], snack: [] };
    for (const row of rows) {
        if ((MEALS as readonly string[]).includes(row.meal)) slots[row.meal as Meal] = [...row.weekdays].sort((a, b) => a - b);
    }
    return slots;
}

/**
 * The meals a day shows, in the order of a day: the ones planned for that
 * weekday, plus any other meal that already has something on it.
 */
export function mealsForDay(day: string, slots: MealSlots, planned: PlannedMeal[]): Meal[] {
    const weekday = weekdayOf(day);
    return MEALS.filter((meal) => slots[meal].includes(weekday) || planned.some((p) => p.day === day && p.meal === meal));
}

/** Meals not shown on a day yet, for "Add another meal". */
export function otherMeals(shown: Meal[]): Meal[] {
    return MEALS.filter((m) => !shown.includes(m));
}

/** Planned meals for one day and meal, oldest first. */
export function plannedFor(planned: PlannedMeal[], day: string, meal: Meal): PlannedMeal[] {
    return planned
        .filter((p) => p.day === day && p.meal === meal)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** Each recipe still to cook from today on, once, for the shopping list. Notes aren't shopped for. */
export function recipesToShop(planned: PlannedMeal[], today: string): string[] {
    const ids = planned.filter((p) => p.recipe_id && p.day >= today).map((p) => p.recipe_id!);
    return [...new Set(ids)];
}

/** "Dinner: Tacos" lines for a day on the calendar, in meal order. */
export function calendarLines(planned: PlannedMeal[], day: string): { meal: Meal; item: PlannedMeal }[] {
    return MEALS.flatMap((meal) => plannedFor(planned, day, meal).map((item) => ({ meal, item })));
}
