/**
 * The lines that sit beside a week of training (part 4 of the health build).
 *
 * Pure: no database import, so the tests load it. Every line is either a fact
 * about what the person recorded or a general point about training, and nothing
 * here sets a target, a rate or a deadline.
 */

import { CONDITION_OPTIONS, DIET_OPTIONS } from '../rules';

export interface WorkoutNoteInput {
    conditions: string[];
    diets: string[];
    goals: { kind: string; title: string; status: string }[];
    /** Sessions dated on or after this week's Sunday. */
    sessionsThisWeek: number;
    /** The week's daily average, when the caller loaded the food week. */
    proteinPerDay?: number | null;
    /** Only when the person has set a protein target and has not hidden it. */
    proteinTargetG?: number | null;
}

/** Conditions worth a word before starting something new. */
const CLEARANCE = ['heart_disease', 'heart_failure', 'pregnancy', 'weakened_immunity', 'osteoporosis', 'kidney_disease'];

/** Diets where protein takes planning rather than luck. */
const PLANT_DIETS = ['vegetarian', 'vegan', 'lacto_vegetarian', 'ovo_vegetarian', 'pescatarian', 'jain', 'buddhist_vegetarian'];

function conditionLabels(keys: string[]): string[] {
    const labels: string[] = [];
    for (const key of keys) {
        const found = CONDITION_OPTIONS.find((option) => option.key === key);
        if (found) labels.push(found.label);
    }
    return labels;
}

function dietLabels(keys: string[]): string[] {
    const labels: string[] = [];
    for (const key of keys) {
        const found = DIET_OPTIONS.find((option) => option.key === key);
        if (found) labels.push(found.label);
    }
    return labels;
}

/** "Because you've noted X": nothing is asked of the person, only named. */
export function clearanceLine(conditions: string[]): string | null {
    const named = conditionLabels(conditions.filter((key) => CLEARANCE.includes(key))).slice(0, 2);
    if (named.length === 0) return null;
    return `You've noted ${named.join(' and ')}. A clinician is the right person to say what a new week of training should look like for you.`;
}

/**
 * Protein against a strength goal, only when the person set both a target and a
 * strength goal: Veldrune has no opinion about the number itself.
 */
export function proteinLine(input: {
    goals: { kind: string; status: string }[];
    proteinPerDay?: number | null;
    proteinTargetG?: number | null;
}): string | null {
    const strength = input.goals.some((goal) => goal.status === 'active' && goal.kind === 'build_strength');
    const target = input.proteinTargetG ?? null;
    const eaten = input.proteinPerDay ?? null;
    if (!strength || !target || target <= 0 || eaten === null) return null;
    if (eaten >= target * 0.75) return null;
    return `Your strength goal and about ${Math.round(eaten)} g of protein a day: protein at each meal is what rebuilds muscle.`;
}

/**
 * At most three lines, most useful first: the clinician note, the protein note
 * for a strength goal, then where a plant-based diet needs a hand.
 */
export function workoutNotes(input: WorkoutNoteInput): string[] {
    const notes: string[] = [];

    const clearance = clearanceLine(input.conditions);
    if (clearance) notes.push(clearance);

    const protein = proteinLine(input);
    if (protein) notes.push(protein);

    const strength = input.goals.some((goal) => goal.status === 'active' && goal.kind === 'build_strength');
    const plant = dietLabels(input.diets.filter((key) => PLANT_DIETS.includes(key)));
    if (strength && plant.length > 0) {
        const label = plant[0];
        notes.push(`On a ${label.charAt(0).toLowerCase()}${label.slice(1)} diet, it pays to put protein at breakfast and after training.`);
    }

    const goal = input.goals.find((item) => item.status === 'active');
    if (goal && input.sessionsThisWeek > 0) {
        const count = input.sessionsThisWeek;
        notes.push(`${count} ${count === 1 ? 'session' : 'sessions'} this week towards “${goal.title}”.`);
    }

    return notes.slice(0, 3);
}
