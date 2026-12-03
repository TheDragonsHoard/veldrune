/**
 * What the overview's chores card lists (owner, Dec 2, 2026): your chores for
 * the coming week, and today's pet tasks nobody has been given yet, which are
 * everyone's job. The Host can choose to see everyone's chores instead.
 *
 * No database imports, so tests can load it.
 */
import type { ChoreAssignment } from './choreApi';
import type { OneOffChore } from './oneOffApi';
import type { Pet, PetLog, Routine, TimeOfDay } from '../pets/petsApi';

/**
 * Where a part of the day falls in a list (owner, Dec 3, 2026: evening feedings
 * shouldn't top the list in the morning). Chores with no set time count as
 * "any time", between midday and evening.
 */
const TIME_RANK: Record<TimeOfDay, number> = { morning: 0, midday: 1, anytime: 2, evening: 3, night: 4 };

export function timeRank(time: TimeOfDay | null | undefined): number {
    return TIME_RANK[time ?? 'anytime'];
}

export type CardItemKind = 'chore' | 'pushed' | 'pet';

export interface CardItem {
    key: string;
    kind: CardItemKind;
    /** The assignment, pushed chore or pet routine id. */
    id: string;
    title: string;
    detail: string | null;
    /** Who it's for; null for pet tasks anyone can do. */
    personId: string | null;
    due: string | null;
    /** Today or earlier (and pet tasks, which are always today). */
    now: boolean;
    /** Before today and still not done. */
    overdue: boolean;
    /** Part of the day, for pet tasks and pet tasks pushed as chores; null for other chores. */
    timeOfDay: TimeOfDay | null;
}

export interface PetTask {
    routine: Routine;
    pet: Pet | undefined;
    /** Today's log, once someone has done it. */
    log: PetLog | undefined;
    /** The chore it was pushed as today, if any; then it shows with the chores instead. */
    pushed: OneOffChore | undefined;
}

/** Routines due on a day (0 = Sunday), with whether they're done or handed to someone, morning first. */
export function petTasksForDay(
    routines: Routine[],
    pets: Pet[],
    logs: PetLog[],
    pushedToday: OneOffChore[],
    weekday: number,
): PetTask[] {
    return routines
        .filter((r) => r.active && (r.frequency === 'daily' || (r.weekdays ?? []).includes(weekday)))
        .sort((a, b) => timeRank(a.time_of_day) - timeRank(b.time_of_day) || a.sort_order - b.sort_order)
        .map((routine) => ({
            routine,
            pet: pets.find((p) => p.id === routine.pet_id),
            log: logs.find((l) => l.routine_id === routine.id),
            pushed: pushedToday.find((o) => o.pet_routine_id === routine.id),
        }));
}

export interface CardInput {
    assignments: ChoreAssignment[];
    oneOffs: OneOffChore[];
    /** Chore definition titles by id. */
    titles: Map<string, string>;
    petTasks: PetTask[];
    /** Each pet routine's part of the day, so a pet task pushed as a chore keeps its place. */
    routineTimes?: Map<string, TimeOfDay>;
    /** Who's looking; their chores are listed. */
    me: string | null;
    /** The Host's choice: everyone's chores, not just their own. */
    showAll: boolean;
    today: string;
    /** The last day to list (today plus six for a week). */
    until: string;
}

/** Still-open chores and unclaimed pet tasks, the most pressing first. */
export function cardItems(input: CardInput): CardItem[] {
    const { today, until } = input;
    const forMe = (personId: string) => input.showAll || personId === input.me;
    const inWindow = (due: string | null) => due === null || due <= until;

    const chores: CardItem[] = input.assignments
        .filter((a) => a.status === 'scheduled' && forMe(a.person_id) && inWindow(a.due_on))
        .map((a) => ({
            key: `s-${a.id}`,
            kind: 'chore' as const,
            id: a.id,
            title: input.titles.get(a.definition_id) ?? 'Chore',
            detail: null,
            personId: a.person_id,
            due: a.due_on,
            now: a.due_on !== null && a.due_on <= today,
            overdue: a.due_on !== null && a.due_on < today,
            timeOfDay: null,
        }));

    const pushed: CardItem[] = input.oneOffs
        .filter((o) => o.status === 'open' && forMe(o.assigned_to) && inWindow(o.due_on))
        .map((o) => ({
            key: `p-${o.id}`,
            kind: 'pushed' as const,
            id: o.id,
            title: o.title,
            detail: o.notes,
            personId: o.assigned_to,
            due: o.due_on,
            now: o.due_on <= today,
            overdue: o.due_on < today,
            timeOfDay: (o.pet_routine_id && input.routineTimes?.get(o.pet_routine_id)) || null,
        }));

    // Unclaimed pet tasks: not done yet, and not pushed to anyone (those are chores above)
    const pets: CardItem[] = input.petTasks
        .filter((t) => !t.log && !t.pushed)
        .map((t) => ({
            key: `r-${t.routine.id}`,
            kind: 'pet' as const,
            id: t.routine.id,
            title: t.pet ? `${t.pet.name}: ${t.routine.title}` : t.routine.title,
            detail: t.routine.detail,
            personId: null,
            due: today,
            now: true,
            overdue: false,
            timeOfDay: t.routine.time_of_day,
        }));

    // Overdue first; then day by day, each day in the order of the day; no-set-day chores last
    return [...chores, ...pushed, ...pets].sort(
        (a, b) =>
            Number(b.overdue) - Number(a.overdue) ||
            (a.due ?? '9999-12-31').localeCompare(b.due ?? '9999-12-31') ||
            timeRank(a.timeOfDay) - timeRank(b.timeOfDay) ||
            a.title.localeCompare(b.title),
    );
}
