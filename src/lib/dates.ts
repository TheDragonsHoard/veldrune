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

/** "Mar 4", or an empty string when the value isn't a day. */
export function formatMonthDay(iso: string): string {
    const date = dayFromIso(iso);
    return date ? monthDay.format(date) : '';
}

/** "Mar 4, 2026", or an empty string when the value isn't a day. */
export function formatMonthDayYear(iso: string): string {
    const date = dayFromIso(iso);
    return date ? monthDayYear.format(date) : '';
}
