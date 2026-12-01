import type { CalendarEvent } from './calendarApi';

/** Stable key for a local calendar day, like "2026-10-22". */
export function dayKey(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function startOfMonth(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function addMonths(date: Date, count: number): Date {
    return new Date(date.getFullYear(), date.getMonth() + count, 1);
}

export interface MonthCell {
    date: Date;
    key: string;
    inMonth: boolean;
}

/** Six weeks of cells starting on Sunday, so the grid is always the same height. */
export function getMonthCells(month: Date): MonthCell[] {
    const first = startOfMonth(month);
    const lead = first.getDay();
    const cells: MonthCell[] = [];

    for (let i = 0; i < 42; i++) {
        const date = new Date(first.getFullYear(), first.getMonth(), 1 - lead + i);
        cells.push({
            date,
            key: dayKey(date),
            inMonth: date.getMonth() === first.getMonth(),
        });
    }
    return cells;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Longest all-day span spread across the grid, as a guard against bad data. */
const MAX_ALL_DAY_SPAN = 366;

/** Day key of a UTC-midnight time, read as a calendar date with no time zone shift. */
function utcDayKey(ms: number): string {
    return new Date(ms).toISOString().slice(0, 10);
}

/**
 * The day keys an event appears on.
 * Timed events appear on their local start day.
 * All-day events appear on every date they cover (Google's end date is exclusive).
 */
function eventDayKeys(event: CalendarEvent): string[] {
    if (!event.all_day) return [dayKey(new Date(event.starts_at))];

    const start = new Date(event.starts_at).getTime();
    const end = event.ends_at ? new Date(event.ends_at).getTime() : start + DAY_MS;
    const days = Math.min(Math.max(1, Math.round((end - start) / DAY_MS)), MAX_ALL_DAY_SPAN);

    const keys: string[] = [];
    for (let i = 0; i < days; i++) {
        keys.push(utcDayKey(start + i * DAY_MS));
    }
    return keys;
}

/** Events keyed by local day. All-day events come first, then the rest in time order. */
export function groupEventsByDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
    const map = new Map<string, CalendarEvent[]>();

    for (const event of events) {
        for (const key of eventDayKeys(event)) {
            const list = map.get(key) ?? [];
            list.push(event);
            map.set(key, list);
        }
    }

    for (const list of map.values()) {
        list.sort((a, b) => {
            if (a.all_day !== b.all_day) return a.all_day ? -1 : 1;
            return new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime();
        });
    }
    return map;
}

export function formatMonthLabel(date: Date): string {
    return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function formatDayLabel(date: Date): string {
    return date.toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
    });
}

/** "All day", "All day, through Dec 7", or a time range for timed events. */
export function formatEventTime(event: CalendarEvent): string {
    if (!event.all_day) return formatTimeRange(event.starts_at, event.ends_at);

    const start = new Date(event.starts_at).getTime();
    const end = event.ends_at ? new Date(event.ends_at).getTime() : start + DAY_MS;
    if (end - start <= DAY_MS) return 'All day';

    // The stored end is exclusive, so the last day is one day earlier
    const lastDay = new Date(end - DAY_MS).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
    });
    return `All day, through ${lastDay}`;
}

export function formatTimeRange(startIso: string, endIso: string | null): string {
    const options: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
    const start = new Date(startIso).toLocaleTimeString(undefined, options);
    if (!endIso) return start;
    const end = new Date(endIso).toLocaleTimeString(undefined, options);
    return `${start} – ${end}`;
}

/** Converts a datetime-local input value (local time) to an ISO timestamp. */
export function localInputToIso(value: string): string {
    return new Date(value).toISOString();
}
