/*
  Home maintenance rules (home_maintenance_phase50.sql), with no database
  import so tests load them (home.test.ts). Dates are local YYYY-MM-DD, and
  today comes from lib/dates rather than a second copy of the rule (M1).
*/

import { localDay } from '../../../lib/dates';

export type RepeatFrom = 'done' | 'schedule';

export interface HomeTaskDates {
    every_months: number;
    repeat_from: RepeatFrom;
    next_due: string;
}

export type DueState = 'overdue' | 'due' | 'soon' | 'later' | 'paused';

export const HOME_CATEGORIES = [
    'Heating and cooling',
    'Safety',
    'Plumbing',
    'Kitchen and appliances',
    'Inside',
    'Outside',
    'Car',
    'Other',
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

function parts(iso: string): [number, number, number] {
    const [y, m, d] = iso.split('-').map(Number);
    return [y, m, d];
}

function iso(y: number, m: number, d: number): string {
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function localToday(now = new Date()): string {
    return localDay(now);
}

/** Whole days from a to b (b later is positive). */
export function daysBetween(a: string, b: string): number {
    const [ay, am, ad] = parts(a);
    const [by, bm, bd] = parts(b);
    return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / DAY_MS);
}

export function addDays(day: string, n: number): string {
    const [y, m, d] = parts(day);
    const t = new Date(Date.UTC(y, m - 1, d) + n * DAY_MS);
    return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Months added the way Postgres does: the 31st becomes the month's last day. */
export function addMonths(day: string, months: number): string {
    const [y, m, d] = parts(day);
    const index = y * 12 + (m - 1) + months;
    const ny = Math.floor(index / 12);
    const nm = (index % 12) + 1;
    const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
    return iso(ny, nm, Math.min(d, last));
}

/** The due date after a job done on doneDay, as home_next_due() works it out. */
export function nextDueAfter(task: HomeTaskDates, doneDay: string): string {
    if (task.repeat_from === 'done') return addMonths(doneDay, task.every_months);
    for (let k = 1; k <= 1000; k++) {
        const d = addMonths(task.next_due, task.every_months * k);
        if (d > doneDay) return d;
    }
    return addMonths(doneDay, task.every_months);
}

export function describeEvery(months: number): string {
    if (months === 1) return 'Every month';
    if (months === 6) return 'Twice a year';
    if (months === 12) return 'Every year';
    if (months % 12 === 0) return `Every ${months / 12} years`;
    return `Every ${months} months`;
}

export function dueState(nextDue: string, today: string, leadDays: number, active = true): DueState {
    if (!active) return 'paused';
    const days = daysBetween(today, nextDue);
    if (days < 0) return 'overdue';
    if (days <= leadDays) return 'due';
    if (days <= 30) return 'soon';
    return 'later';
}

function shortDate(day: string, withYear: boolean): string {
    const [y, m, d] = parts(day);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', {
        weekday: withYear ? undefined : 'short',
        month: 'short',
        day: 'numeric',
        year: withYear ? 'numeric' : undefined,
    });
}

/** "Due today", "Overdue by 3 days", "Due in 5 days", "Due Mar 1, 2027". */
export function dueLabel(nextDue: string, today: string): string {
    const days = daysBetween(today, nextDue);
    if (days === 0) return 'Due today';
    if (days === 1) return 'Due tomorrow';
    if (days === -1) return 'Overdue by 1 day';
    if (days < 0) return `Overdue by ${-days} days`;
    if (days <= 14) return `Due in ${days} days`;
    return `Due ${shortDate(nextDue, parts(nextDue)[0] !== parts(today)[0])}`;
}

export function formatDay(day: string, today: string): string {
    return shortDate(day, parts(day)[0] !== parts(today)[0]);
}

/**
 * A first due date for a job added from the suggestions: the 1st of its usual
 * month (this year if that's still ahead, else next year), or a week from
 * today for jobs that count from when they're done.
 */
export function firstDue(month: number | undefined, today: string): string {
    if (!month) return addDays(today, 7);
    const [y] = parts(today);
    const thisYear = iso(y, month, 1);
    return thisYear >= today ? thisYear : iso(y + 1, month, 1);
}

const STATE_ORDER: Record<DueState, number> = { overdue: 0, due: 1, soon: 2, later: 3, paused: 4 };

/** Overdue first, then by due date; paused jobs last. */
export function sortJobs<T extends { next_due: string; lead_days: number; active: boolean; title: string }>(
    jobs: T[],
    today: string,
): T[] {
    return [...jobs].sort(
        (a, b) =>
            STATE_ORDER[dueState(a.next_due, today, a.lead_days, a.active)] -
                STATE_ORDER[dueState(b.next_due, today, b.lead_days, b.active)] ||
            a.next_due.localeCompare(b.next_due) ||
            a.title.localeCompare(b.title),
    );
}

/** Cost per year at the latest price: what one costs times how often it comes round. */
export function yearlyCost(lastCents: number | null, everyMonths: number): number | null {
    if (lastCents == null || lastCents <= 0) return null;
    return Math.round((lastCents * 12) / everyMonths);
}
