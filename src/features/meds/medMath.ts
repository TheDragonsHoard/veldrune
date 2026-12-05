import { localDay } from '../../lib/dates';

/*
  Medication rules with no database import, so tests can load them
  (meds.test.ts). The schedule itself comes from medication_day() in the
  database, which works in the household's time zone.
*/

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** "08:00:00" or "08:00" as "8:00 AM". */
export function formatTime(time: string): string {
    const [h, m] = time.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return time;
    const hour = h % 12 === 0 ? 12 : h % 12;
    return `${hour}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "08:00:00" as "08:00", for time inputs. */
export function inputTime(time: string): string {
    return time.slice(0, 5);
}

/** Which days, in words: "Every day", "Weekdays", "Weekends", or "Mon, Wed, Fri". */
export function describeDays(days: number[] | null | undefined): string {
    if (!days || days.length === 0 || days.length === 7) return 'Every day';
    const sorted = [...new Set(days)].sort((a, b) => a - b);
    const key = sorted.join(',');
    if (key === '1,2,3,4,5') return 'Weekdays';
    if (key === '0,6') return 'Weekends';
    return sorted.map((d) => WEEKDAYS[d]).join(', ');
}

/** "8:00 AM and 8:00 PM, every day", or "As needed". */
export function describeSchedule(times: string[], days: number[] | null | undefined): string {
    if (times.length === 0) return 'As needed';
    const sorted = [...times].sort();
    const at = sorted.map(formatTime);
    const list = at.length <= 2 ? at.join(' and ') : `${at.slice(0, -1).join(', ')} and ${at[at.length - 1]}`;
    return `${list}, ${describeDays(days).toLowerCase()}`;
}

/** Time of day for a dose's moment, in this browser's clock: "8:00 AM". */
export function formatMoment(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export type DoseState = 'taken' | 'skipped' | 'late' | 'due' | 'later';

/**
 * Where a scheduled dose stands: marked, late (more than an hour past and not
 * marked), due (within the hour either side), or later today.
 */
export function doseState(dueAt: string, status: string | null, now: Date = new Date()): DoseState {
    if (status === 'taken' || status === 'skipped') return status;
    const diff = new Date(dueAt).getTime() - now.getTime();
    if (diff < -60 * 60_000) return 'late';
    if (diff <= 60 * 60_000) return 'due';
    return 'later';
}

export interface DoseTally {
    late: number;
    due: number;
    taken: number;
    skipped: number;
    later: number;
}

const TALLY_ORDER: DoseState[] = ['late', 'due', 'taken', 'skipped', 'later'];

/** How today's doses stand, counted by state. */
export function tallyDoses(states: DoseState[]): DoseTally {
    const tally: DoseTally = { late: 0, due: 0, taken: 0, skipped: 0, later: 0 };
    for (const state of states) tally[state] += 1;
    return tally;
}

/** "2 late · 1 taken", leaving out the states that have none. */
export function doseSummaryText(tally: DoseTally): string {
    return TALLY_ORDER.filter((state) => tally[state] > 0)
        .map((state) => `${tally[state]} ${state}`)
        .join(' · ');
}

/** Supply left, in words, with a warning once it's at or under the refill level. */
export function supplyNote(supply: number | null, refillAt: number | null): { text: string; low: boolean } | null {
    if (supply === null) return null;
    const low = refillAt !== null && supply <= refillAt;
    return { text: `${supply} left${low ? ', time to refill' : ''}`, low };
}

/** The local date as YYYY-MM-DD. */
export function isoDay(date: Date = new Date()): string {
    return localDay(date);
}
