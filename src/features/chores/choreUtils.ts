import { WEEKDAY_LABELS, type ChoreAssignment, type ChoreDefinition, type ChoreInput } from './choreApi';

export function isoDate(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function todayIso(): string {
    return isoDate(new Date());
}

export function shiftDays(iso: string, days: number): string {
    const date = new Date(`${iso}T00:00:00`);
    date.setDate(date.getDate() + days);
    return isoDate(date);
}

export function formatDue(due: string | null): string {
    if (!due) return 'No set day';
    return new Date(`${due}T00:00:00`).toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
    });
}

export function describeFrequency(
    def: Pick<ChoreDefinition, 'frequency' | 'weekdays' | 'month_day'>,
): string {
    if (def.frequency === 'daily') return 'Every day';
    if (def.frequency === 'monthly') return `Day ${def.month_day ?? 1} of each month`;
    if (def.weekdays && def.weekdays.length > 0) {
        return def.weekdays.map((d) => WEEKDAY_LABELS[d]).join(', ');
    }
    return 'Once a week, any day';
}

/** Sorts by date (no set day last), then by chore name. */
export function compareAssignments(titles: Map<string, string>) {
    return (a: ChoreAssignment, b: ChoreAssignment) =>
        (a.due_on ?? '9999-12-31').localeCompare(b.due_on ?? '9999-12-31') ||
        (titles.get(a.definition_id) ?? '').localeCompare(titles.get(b.definition_id) ?? '');
}

/** Turns an existing chore into the input the form and toggles save. */
export function toInput(def: ChoreDefinition, active = def.active): ChoreInput {
    return {
        id: def.id,
        title: def.title,
        description: def.description ?? '',
        frequency: def.frequency,
        weekdays: def.weekdays ?? [],
        monthDay: def.month_day,
        minutes: def.minutes,
        active,
    };
}
