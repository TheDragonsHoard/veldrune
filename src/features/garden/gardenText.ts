/** Small date helpers for the Garden tab, in the viewer's own calendar. */

export function localToday(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parse(iso: string): Date {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
}

/** "Feb 16" */
export function shortDate(iso: string): string {
    return parse(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** "Feb 16 – Mar 2", or one date when both ends match */
export function dateRange(from: string, to: string): string {
    return from === to ? shortDate(from) : `${shortDate(from)} – ${shortDate(to)}`;
}

/** "04-13" → "Apr 13" */
export function monthDay(md: string): string {
    return shortDate(`2001-${md}`);
}

/** "2027-03" → "March 2027" */
export function monthLabel(month: string): string {
    return parse(`${month}-01`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function lastDayOf(month: string): string {
    const [y, m] = month.split('-').map(Number);
    return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
}

export function shiftMonth(month: string, by: number): string {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + by, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function timeOfDay(date: Date): string {
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/** "13 h 42 min" */
export function duration(ms: number): string {
    const minutes = Math.round(ms / 60_000);
    return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
