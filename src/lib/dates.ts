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
