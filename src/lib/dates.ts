/*
  Calendar days in the viewer's own time zone.

  Never build these from toISOString(): an evening in Central time is already
  tomorrow in UTC, so "today" would move a day for half the country. Everything
  here reads and writes the local calendar.
*/

/** The local calendar day as YYYY-MM-DD. */
export function localDay(date: Date = new Date()): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/** The local month as YYYY-MM. */
export function localMonth(date: Date = new Date()): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** The local midnight of a YYYY-MM-DD day (a full timestamp is accepted too), or null. */
export function dayFromIso(iso: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isNaN(date.getTime()) ? null : date;
}

const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const monthDayYear = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** A day given either as YYYY-MM-DD or as a Date already in the reader's zone. */
function toDay(value: string | Date): Date | null {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    return dayFromIso(value);
}

/** "Mar 4", or an empty string when the value isn't a day. */
export function formatMonthDay(value: string | Date): string {
    const date = toDay(value);
    return date ? monthDay.format(date) : '';
}

/** "Mar 4, 2026", or an empty string when the value isn't a day. */
export function formatMonthDayYear(value: string | Date): string {
    const date = toDay(value);
    return date ? monthDayYear.format(date) : '';
}

const longDay = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

/** "December 6, 2026", or an empty string when the value isn't a day. */
export function formatLongDay(value: string | Date): string {
    const date = toDay(value);
    return date ? longDay.format(date) : '';
}

/**
 * A time of day as the database and time inputs write it ("08:00" or
 * "08:00:00") in the reader's clock: "8:00 AM". One copy for every feature,
 * so a dose, a routine and a visit never read the hour differently.
 */
export function formatTime(time: string): string {
    const [hour, minute] = time.split(':').map(Number);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return time;
    const shown = hour % 12 === 0 ? 12 : hour % 12;
    return `${shown}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** A moment's time of day in the browser's own clock: "8:00 AM". */
export function formatMomentTime(iso: string): string {
    return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** A moment as a short date and time in the browser's own clock: "Dec 7, 3:05 PM". */
export function formatMomentDateTime(iso: string): string {
    return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const DAY_MS = 86_400_000;

function dayParts(day: string): [number, number, number] {
    const [y, m, d] = day.split('-').map(Number);
    return [y, m, d];
}

/**
 * A YYYY-MM-DD day moved by whole days. Worked in UTC on the day's own numbers,
 * so a daylight-saving change never lands it on the wrong date.
 */
export function addDays(day: string, n: number): string {
    const [y, m, d] = dayParts(day);
    const t = new Date(Date.UTC(y, m - 1, d) + n * DAY_MS);
    return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** The weekday of a YYYY-MM-DD day, 0 being Sunday. */
export function weekdayOf(day: string): number {
    const [y, m, d] = dayParts(day);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * The Sunday that starts the week holding a day: the calendar, the meal plan,
 * the food journal and the workout series all count weeks this way. One copy,
 * here, since three features had written it themselves.
 */
export function weekStart(day: string): string {
    return addDays(day, -weekdayOf(day));
}

/** Whole days from YYYY-MM-DD day a to day b (b later is positive). */
export function daysBetween(a: string, b: string): number {
    const [ay, am, ad] = dayParts(a);
    const [by, bm, bd] = dayParts(b);
    return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / DAY_MS);
}
