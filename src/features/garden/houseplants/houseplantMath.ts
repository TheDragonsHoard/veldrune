import type { CareKind } from './houseplantCare';

/*
  Houseplant care rules (houseplants_phase51.sql), with no database import so
  tests load them (houseplants.test.ts). Days are local YYYY-MM-DD.
*/

export interface CareRoutine {
    id: string;
    plant_id: string;
    kind: CareKind;
    label: string | null;
    every_days: number;
    winter_slower: boolean;
    next_due: string;
    assigned_to: string | null;
    notes: string | null;
    active: boolean;
}

export const CARE_LABELS: Record<CareKind | 'note', string> = {
    water: 'Water',
    fertilize: 'Feed',
    mist: 'Mist',
    rotate: 'Turn',
    repot: 'Repot',
    prune: 'Prune',
    clean: 'Dust the leaves',
    pests: 'Check for pests',
    other: 'Care',
    note: 'Note',
};

export const CARE_KINDS: CareKind[] = ['water', 'fertilize', 'mist', 'rotate', 'prune', 'clean', 'pests', 'repot', 'other'];

export function careLabel(r: Pick<CareRoutine, 'kind' | 'label'>): string {
    return r.kind === 'other' && r.label ? r.label : CARE_LABELS[r.kind];
}

function parts(day: string): [number, number, number] {
    const [y, m, d] = day.split('-').map(Number);
    return [y, m, d];
}

export function addDays(day: string, n: number): string {
    const [y, m, d] = parts(day);
    const t = new Date(Date.UTC(y, m - 1, d) + n * 86_400_000);
    return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

export function daysBetween(a: string, b: string): number {
    const [ay, am, ad] = parts(a);
    const [by, bm, bd] = parts(b);
    return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** Days until the next one from a day, as houseplant_interval() works it out: half again in Nov to Feb when it slows in winter. */
export function intervalFrom(r: Pick<CareRoutine, 'every_days' | 'winter_slower'>, day: string): number {
    const month = parts(day)[1];
    return r.winter_slower && [11, 12, 1, 2].includes(month) ? Math.ceil(r.every_days * 1.5) : r.every_days;
}

export function nextAfter(r: Pick<CareRoutine, 'every_days' | 'winter_slower'>, doneDay: string): string {
    return addDays(doneDay, intervalFrom(r, doneDay));
}

export function describeEveryDays(days: number): string {
    if (days === 1) return 'Every day';
    if (days === 7) return 'Every week';
    if (days === 14) return 'Every 2 weeks';
    if (days % 365 === 0) return days === 365 ? 'Every year' : `Every ${days / 365} years`;
    if (days % 30 === 0) return days === 30 ? 'Every month' : `Every ${days / 30} months`;
    if (days % 7 === 0) return `Every ${days / 7} weeks`;
    return `Every ${days} days`;
}

export function dueText(nextDue: string, today: string): string {
    const d = daysBetween(today, nextDue);
    if (d === 0) return 'Today';
    if (d === 1) return 'Tomorrow';
    if (d === -1) return '1 day late';
    if (d < 0) return `${-d} days late`;
    if (d < 7) return `In ${d} days`;
    const [y, m, day] = parts(nextDue);
    return new Date(y, m - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/**
 * Care due today or late, for plants still growing: late first, then by plant
 * name, water before the rest.
 */
export function dueToday<P extends { id: string; status: string }>(
    routines: CareRoutine[],
    plants: P[],
    today: string,
    nameOf: (p: P) => string,
): { routine: CareRoutine; plant: P; late: number }[] {
    const byId = new Map(plants.map((p) => [p.id, p]));
    return routines
        .filter((r) => r.active && r.next_due <= today)
        .map((r) => ({ routine: r, plant: byId.get(r.plant_id), late: daysBetween(r.next_due, today) }))
        .filter((x): x is { routine: CareRoutine; plant: P; late: number } => Boolean(x.plant) && x.plant!.status === 'growing')
        .sort(
            (a, b) =>
                b.late - a.late ||
                nameOf(a.plant).localeCompare(nameOf(b.plant)) ||
                CARE_KINDS.indexOf(a.routine.kind) - CARE_KINDS.indexOf(b.routine.kind),
        );
}

/** What to call a plant: its nickname, else its common name, else its botanical name. */
export function plantName(p: { nickname: string | null; common_name: string | null; scientific_name: string }): string {
    return p.nickname || p.common_name || p.scientific_name;
}
