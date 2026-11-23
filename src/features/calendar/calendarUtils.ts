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

/** Events keyed by local day, each day's events in time order. */
export function groupEventsByDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
    const map = new Map<string, CalendarEvent[]>();

    for (const event of events) {
        const key = dayKey(new Date(event.starts_at));
        const list = map.get(key) ?? [];
        list.push(event);
        map.set(key, list);
    }

    for (const list of map.values()) {
        list.sort(
            (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
        );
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
