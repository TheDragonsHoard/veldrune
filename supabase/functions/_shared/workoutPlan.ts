/**
 * Veldrune's routine rulebook (health_foundation_phase78).
 *
 * GymFit has no routine endpoint, so the week is built here: the split comes
 * from how many days someone has, the sets and rests from their goal, and the
 * exercises from GymFit's catalog, filtered by the equipment they have and the
 * level they're at. Sets, reps and rests are Veldrune's own numbers, not
 * GymFit's, and a saved routine therefore keeps working when GymFit is down.
 *
 * Pure: no network, no Deno, no database. Vitest tests it, and the Edge
 * Function is the only caller.
 */

export const GOAL_KINDS = ['lose_weight', 'build_strength', 'improve_endurance', 'stay_active', 'custom'] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];

export const EXPERIENCES = ['beginner', 'intermediate', 'advanced'] as const;
export type Experience = (typeof EXPERIENCES)[number];

export const FOCUSES = ['legs', 'chest', 'back', 'shoulders', 'arms', 'core', 'cardio', 'mobility', 'full_body'] as const;
export type Focus = (typeof FOCUSES)[number];

export interface ExerciseCandidate {
    id: string;
    slug: string | null;
    name: string;
    equipment: string | null;
    difficulty: string | null;
    primaryGroups: string[];
}

export interface PlanInput {
    goal: GoalKind;
    experience: Experience;
    equipment: string[];
    minutes: number;
    daysPerWeek: number;
    /** One line each from what the person eats, when their log has something to say. */
    dietNotes?: string[];
}

export interface PlannedItem {
    exerciseId: string;
    slug: string | null;
    name: string;
    sets: number;
    reps: number | null;
    durationSeconds: number | null;
    restSeconds: number;
    why: string;
}

export interface PlannedDay {
    name: string;
    focuses: Focus[];
    items: PlannedItem[];
}

export interface WorkoutPlan {
    days: PlannedDay[];
    reasons: string[];
    /** Something the person should know about this plan, or null. */
    note: string | null;
}

/** What each goal means for a set, in plain numbers and plain words. */
const SCHEME: Record<GoalKind, { sets: number; reps: number | null; rest: number; why: string }> = {
    build_strength: {
        sets: 3,
        reps: 8,
        rest: 90,
        why: 'Strength: 3 sets of 8 with 90 seconds between them, so you can add weight when 8 feels easy.',
    },
    lose_weight: {
        sets: 3,
        reps: 12,
        rest: 45,
        why: 'Shorter rests keep your heart rate up, which burns more in the same session.',
    },
    improve_endurance: {
        sets: 2,
        reps: 15,
        rest: 30,
        why: 'Higher reps and half-minute rests build stamina rather than a single heavy lift.',
    },
    stay_active: {
        sets: 2,
        reps: 10,
        rest: 60,
        why: 'Two steady sets of 10: enough to keep the habit, easy to fit into a busy week.',
    },
    custom: {
        sets: 3,
        reps: 10,
        rest: 60,
        why: 'Three sets of 10 with a minute between them: a balanced starting point.',
    },
};

interface DayTemplate {
    name: string;
    focuses: Focus[];
}

/** The week's shape by how many days someone has. Seven is six plus a rest day. */
const SPLITS: Record<number, DayTemplate[]> = {
    1: [{ name: 'Full body', focuses: ['legs', 'chest', 'back', 'core'] }],
    2: [
        { name: 'Full body A', focuses: ['legs', 'chest', 'back', 'core'] },
        { name: 'Full body B', focuses: ['legs', 'shoulders', 'back', 'core'] },
    ],
    3: [
        { name: 'Full body A', focuses: ['legs', 'chest', 'back'] },
        { name: 'Full body B', focuses: ['legs', 'shoulders', 'back'] },
        { name: 'Full body C', focuses: ['legs', 'arms', 'core'] },
    ],
    4: [
        { name: 'Upper A', focuses: ['chest', 'back', 'shoulders', 'arms'] },
        { name: 'Lower A', focuses: ['legs', 'core'] },
        { name: 'Upper B', focuses: ['chest', 'back', 'arms'] },
        { name: 'Lower B', focuses: ['legs', 'core'] },
    ],
    5: [
        { name: 'Push', focuses: ['chest', 'shoulders', 'arms'] },
        { name: 'Pull', focuses: ['back', 'arms'] },
        { name: 'Legs', focuses: ['legs', 'core'] },
        { name: 'Upper', focuses: ['chest', 'back'] },
        { name: 'Lower', focuses: ['legs', 'core'] },
    ],
    6: [
        { name: 'Push', focuses: ['chest', 'shoulders', 'arms'] },
        { name: 'Pull', focuses: ['back', 'arms'] },
        { name: 'Legs', focuses: ['legs', 'core'] },
        { name: 'Push', focuses: ['chest', 'shoulders', 'arms'] },
        { name: 'Pull', focuses: ['back', 'arms'] },
        { name: 'Legs', focuses: ['legs', 'core'] },
    ],
};

const EXPERIENCE_RANK: Record<Experience, number> = { beginner: 0, intermediate: 1, advanced: 2 };
const DIFFICULTY_RANK: Record<string, number> = { beginner: 0, intermediate: 1, advanced: 2 };

export function clampDays(days: number): number {
    if (!Number.isFinite(days)) return 3;
    return Math.min(6, Math.max(1, Math.round(days)));
}

/**
 * Every focus the plan will need, so the caller fetches each pool once. A
 * cardio finisher comes with the goals that want one, and every session ends
 * with a few minutes of easy movement.
 */
export function focusesForDays(days: number, goal: GoalKind = 'stay_active'): Focus[] {
    const requested = Number.isFinite(days) ? Math.round(days) : 3;
    const templates = SPLITS[clampDays(requested)];
    const base: Focus[] = [...new Set(templates.flatMap((day) => day.focuses))];
    if (goal !== 'build_strength') base.push('cardio');
    base.push('mobility');
    return base;
}

function setsFor(goal: GoalKind, experience: Experience): number {
    const base = SCHEME[goal].sets;
    if (experience === 'beginner') return Math.max(2, base - 1);
    if (experience === 'advanced') return Math.min(5, base + 1);
    return base;
}

function hasEquipment(candidate: ExerciseCandidate, owned: string[]): boolean {
    const used = (candidate.equipment ?? '').trim().toLowerCase();
    if (!used) return true;
    if (used === 'bodyweight') return true;
    return owned.some((item) => item.trim().toLowerCase() === used);
}

function atLevel(candidate: ExerciseCandidate, experience: Experience): boolean {
    const rank = DIFFICULTY_RANK[(candidate.difficulty ?? '').trim().toLowerCase()];
    // An unknown difficulty is not held against the exercise
    if (rank === undefined) return true;
    return rank <= EXPERIENCE_RANK[experience];
}

/**
 * The choices for one focus: what they have, at their level, without repeating
 * something already in the session. If their level or equipment leaves nothing,
 * the wider pool is used rather than an empty slot, and the plan says so.
 */
function pick(
    pool: ExerciseCandidate[] | undefined,
    input: PlanInput,
    count: number,
    used: Set<string>,
): { picked: ExerciseCandidate[]; relaxed: boolean } {
    const fresh = (pool ?? []).filter((c) => !used.has(c.id));
    const strict = fresh.filter((c) => hasEquipment(c, input.equipment) && atLevel(c, input.experience));
    const loose = fresh.filter((c) => hasEquipment(c, input.equipment));
    const picked = (strict.length ? strict : loose).slice(0, count);
    for (const c of picked) used.add(c.id);
    return { picked, relaxed: strict.length === 0 && picked.length > 0 };
}

function itemFor(candidate: ExerciseCandidate, input: PlanInput, focus: Focus): PlannedItem {
    const scheme = SCHEME[input.goal];
    // Cardio and mobility are timed, not counted in reps
    if (focus === 'cardio' || focus === 'mobility') {
        const minutes = focus === 'cardio' ? 10 : 5;
        return {
            exerciseId: candidate.id,
            slug: candidate.slug,
            name: candidate.name,
            sets: 1,
            reps: null,
            durationSeconds: minutes * 60,
            restSeconds: 0,
            why: focus === 'cardio' ? `${minutes} minutes to finish, at a pace you could talk through.` : `${minutes} minutes of easy movement.`,
        };
    }
    return {
        exerciseId: candidate.id,
        slug: candidate.slug,
        name: candidate.name,
        sets: setsFor(input.goal, input.experience),
        reps: scheme.reps,
        durationSeconds: null,
        restSeconds: scheme.rest,
        why: scheme.why,
    };
}

function equipmentLine(input: PlanInput): string {
    const owned = input.equipment.map((e) => e.trim()).filter(Boolean);
    if (owned.length === 0) return 'Bodyweight only, so it works anywhere.';
    if (owned.length === 1) return `Using ${owned[0].toLowerCase()}.`;
    const last = owned[owned.length - 1];
    return `Using ${owned.slice(0, -1).join(', ').toLowerCase()} and ${last.toLowerCase()}.`;
}

const GOAL_LINE: Record<GoalKind, string> = {
    build_strength: 'For strength, the week pairs big movements with long rests.',
    lose_weight: 'For losing weight, the week keeps you moving with short rests.',
    improve_endurance: 'For endurance, the week favours longer sets and little rest.',
    stay_active: 'For staying active, the week is moderate and repeatable.',
    custom: 'A balanced week you can adjust as you go.',
};

export function planWeek(input: PlanInput, pools: Partial<Record<Focus, ExerciseCandidate[]>>): WorkoutPlan {
    const days = clampDays(input.daysPerWeek);
    const templates = SPLITS[days];
    const minutes = Math.min(180, Math.max(10, Math.round(input.minutes || 45)));
    // A rough budget: one exercise per ~8 minutes, within reason
    const maxItems = Math.min(8, Math.max(3, Math.round(minutes / 8)));
    let relaxed = false;
    const missing: Focus[] = [];

    const planned: PlannedDay[] = templates.map((template) => {
        // A session never repeats a movement, but it can come back next week
        const used = new Set<string>();
        const perFocus = template.focuses.length >= 3 ? 2 : 3;
        const items: PlannedItem[] = [];
        for (const focus of template.focuses) {
            if (items.length >= maxItems) break;
            const count = Math.min(perFocus, maxItems - items.length);
            const { picked, relaxed: wasRelaxed } = pick(pools[focus], input, count, used);
            if (wasRelaxed) relaxed = true;
            if (picked.length === 0) {
                if (!missing.includes(focus)) missing.push(focus);
                continue;
            }
            for (const candidate of picked) items.push(itemFor(candidate, input, focus));
        }
        // A cardio finisher where the goal wants one, then a few minutes to cool down
        if (input.goal !== 'build_strength' && pools.cardio?.length) {
            const { picked } = pick(pools.cardio, input, 1, used);
            for (const candidate of picked) items.push(itemFor(candidate, input, 'cardio'));
        }
        if (pools.mobility?.length) {
            const { picked } = pick(pools.mobility, input, 1, used);
            for (const candidate of picked) items.push(itemFor(candidate, input, 'mobility'));
        }
        return { name: template.name, focuses: template.focuses, items };
    });

    const reasons = [
        `${days === 1 ? 'One day' : `${days} days`} a week, about ${minutes} minutes a session.`,
        GOAL_LINE[input.goal],
        SCHEME[input.goal].why,
        equipmentLine(input),
        ...(input.dietNotes ?? []),
    ];

    const notes: string[] = [];
    if (missing.length > 0) notes.push(`No exercise in the library matched ${missing.join(' or ')} with your equipment.`);
    if (relaxed) notes.push('A few exercises are a step above or below your level, since that is what matched.');
    if (Math.round(input.daysPerWeek) >= 7) notes.push('Six days is the most this builds; the seventh is a rest day.');
    if (planned.every((day) => day.items.length === 0)) {
        notes.push('GymFit sent no exercises this time, so there is nothing to show yet.');
    }

    return { days: planned, reasons, note: notes.length ? notes.join(' ') : null };
}
