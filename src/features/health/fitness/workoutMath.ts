/**
 * Workout and goal maths (health_fitness_phase80).
 *
 * Volume, weekly series, goal progress and units — all pure, so the tests load
 * it and the components stay dumb. Days come from lib/dates, never toISOString.
 */
import { dayFromIso, localDay } from '../../../lib/dates';

export type GoalKind = 'weight' | 'waist' | 'strength' | 'cardio' | 'nutrition' | 'habit' | 'other';

export const GOAL_KINDS: { key: GoalKind; label: string; unit: string | null }[] = [
    { key: 'weight', label: 'Weight', unit: 'kg' },
    { key: 'waist', label: 'Waist', unit: 'cm' },
    { key: 'strength', label: 'Strength', unit: 'kg' },
    { key: 'cardio', label: 'Cardio', unit: 'min' },
    { key: 'nutrition', label: 'Nutrition', unit: null },
    { key: 'habit', label: 'Habit', unit: null },
    { key: 'other', label: 'Something else', unit: null },
];

export type Felt = 'easy' | 'good' | 'hard' | 'too_hard';

export const FELT_LABELS: Record<Felt, string> = {
    easy: 'Easy',
    good: 'About right',
    hard: 'Hard',
    too_hard: 'Too hard',
};

const round = (value: number): number => Math.round(value * 10) / 10;

/** One exercise's work: sets × reps × weight. Bodyweight work has no volume. */
export function setVolume(row: { sets?: number | null; reps?: number | null; weightKg?: number | null }): number {
    const sets = row.sets ?? 0;
    const reps = row.reps ?? 0;
    const weight = row.weightKg ?? 0;
    if (sets <= 0 || reps <= 0 || weight <= 0) return 0;
    return round(sets * reps * weight);
}

/** Everything lifted in a session, in kilograms. */
export function sessionVolume(sets: { sets?: number | null; reps?: number | null; weightKg?: number | null }[]): number {
    return round(sets.reduce((sum, row) => sum + setVolume(row), 0));
}

/** "1,240 kg", "—" when nothing was weighed. */
export function formatVolume(kg: number): string {
    if (!kg) return '—';
    return `${Math.round(kg).toLocaleString('en-US')} kg`;
}

/** "45 min", "1 h 10 min". */
export function formatMinutes(minutes: number | null | undefined): string {
    if (!minutes || minutes <= 0) return '—';
    const whole = Math.round(minutes);
    if (whole < 60) return `${whole} min`;
    const hours = Math.floor(whole / 60);
    const rest = whole % 60;
    return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export const KG_PER_LB = 0.45359237;

export function kgToLb(kg: number): number {
    return round(kg / KG_PER_LB);
}

export function lbToKg(lb: number): number {
    return round(lb * KG_PER_LB);
}

/** A weight in the person's own units. */
export function formatWeight(kg: number | null | undefined, units: 'imperial' | 'metric'): string {
    if (kg === null || kg === undefined) return '—';
    if (units === 'metric') return `${round(kg)} kg`;
    return `${Math.round(kgToLb(kg))} lb`;
}

/** The Sunday that starts a day's week, as the calendar and the journal count it. */
export function weekStart(day: string): string {
    const date = dayFromIso(day) ?? new Date();
    date.setDate(date.getDate() - date.getDay());
    return localDay(date);
}

export function shiftDay(day: string, by: number): string {
    const date = dayFromIso(day) ?? new Date();
    date.setDate(date.getDate() + by);
    return localDay(date);
}

const SHORT_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
export function weekLabel(day: string): string {
    const date = dayFromIso(day);
    return date ? SHORT_DAY.format(date) : day;
}

export interface SessionLike {
    day: string;
    minutes?: number | null;
    volume: number;
}

export interface WeekPoint {
    start: string;
    label: string;
    sessions: number;
    minutes: number;
    volume: number;
}

/**
 * The last `weeks` weeks, oldest first, with empty weeks kept so a quiet stretch
 * shows as a gap rather than vanishing.
 */
export function weeklySeries(sessions: SessionLike[], weeks: number, endDay: string): WeekPoint[] {
    const lastStart = weekStart(endDay);
    const starts: string[] = [];
    for (let index = weeks - 1; index >= 0; index -= 1) {
        starts.push(shiftDay(lastStart, -7 * index));
    }
    return starts.map((start) => {
        const mine = sessions.filter((session) => weekStart(session.day) === start);
        return {
            start,
            label: weekLabel(start),
            sessions: mine.length,
            minutes: mine.reduce((sum, session) => sum + (session.minutes ?? 0), 0),
            volume: round(mine.reduce((sum, session) => sum + session.volume, 0)),
        };
    });
}

/**
 * How far along a goal is, 0 to 100, from where it started toward its target.
 * Null when the numbers can't say anything honest: no start, no target, or a
 * target equal to the start.
 */
export function goalProgress(start: number | null, current: number | null, target: number | null): number | null {
    if (start === null || current === null || target === null) return null;
    const span = target - start;
    if (span === 0) return null;
    const share = ((current - start) / span) * 100;
    return Math.max(0, Math.min(100, Math.round(share)));
}

/** Where a goal stands in words, without ever promising a date. */
export function goalState(goal: {
    start_value: number | null;
    current_value: number | null;
    target_value: number | null;
    target_unit: string | null;
}): string {
    const unit = goal.target_unit ? ` ${goal.target_unit}` : '';
    if (goal.current_value === null) return 'No progress logged yet';
    if (goal.target_value === null) return `Now ${round(goal.current_value)}${unit}`;
    return `Now ${round(goal.current_value)}${unit} of ${round(goal.target_value)}${unit}`;
}

/** The most recent measurement's weight, for a goal's progress. */
export function latestValue<T extends { day: string }>(rows: T[]): T | null {
    if (rows.length === 0) return null;
    return [...rows].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))[0];
}

/** A routine's days, grouped for the card: day 1 is not a weekday, just order. */
export function routineDays<T extends { dayIndex: number; position: number }>(items: T[]): { day: number; items: T[] }[] {
    const map = new Map<number, T[]>();
    for (const item of [...items].sort((a, b) => a.dayIndex - b.dayIndex || a.position - b.position)) {
        const list = map.get(item.dayIndex) ?? [];
        list.push(item);
        map.set(item.dayIndex, list);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([day, list]) => ({ day, items: list }));
}

/** "3 × 8 at 20 kg", "20 min", or just the name when the routine doesn't say. */
export function describeSet(item: {
    sets: number | null;
    reps: number | null;
    weightKg?: number | null;
    minutes: number | null;
}): string {
    if (item.minutes) return `${item.minutes} min`;
    if (item.sets && item.reps) {
        const load = item.weightKg ? ` at ${round(item.weightKg)} kg` : '';
        return `${item.sets} × ${item.reps}${load}`;
    }
    return 'As you like';
}
