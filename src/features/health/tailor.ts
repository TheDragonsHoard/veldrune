import type { MemberProfile } from './healthApi';
import { CONDITION_OPTIONS, fitFor, flagsFor, gardenNotes, problemTags, type Flag, type GardenNote, type Profile, type Tag } from './rules';
import { reviewSwaps, swapGroupFor } from './swaps';
import { nutritionFlags } from '../nutrition/nutritionFlags';
import type { Nutrition } from '../nutrition/nutritionMath';

const conditionLabel = (key: string) => CONDITION_OPTIONS.find((o) => o.key === key)?.label ?? key;

export const FIT_LABELS = { fits: 'Fits', caution: 'Go easy', conflict: 'Needs a swap' } as const;

/** The flags on one ingredient for the people eating, most serious first. */
export function ingredientFlags(eating: MemberProfile[], name: string): Flag[] {
    return eating.flatMap((p) => flagsFor(p, [{ name }]));
}

/** Everything that's a problem for anyone eating, for judging swaps. */
export function problemsFor(eating: Profile[]): Set<Tag> {
    const tags = new Set<Tag>();
    for (const p of eating) for (const t of problemTags(p)) tags.add(t);
    return tags;
}

/**
 * How a recipe sits with everyone eating:
 *   fits      nothing flagged
 *   caution   only things to limit or watch
 *   swaps     something to avoid, but the substitution guide has a swap for
 *             each that clears it without bringing in another problem (or it's
 *             a free-text avoid, which can be left out)
 *   conflict  something to avoid with no clean swap
 */
export type RecipeFit = 'fits' | 'caution' | 'swaps' | 'conflict';

export const RECIPE_FIT_LABELS: Record<RecipeFit, string> = {
    fits: 'Fits everyone',
    caution: 'Go easy',
    swaps: 'Fits with swaps',
    conflict: 'Not a fit',
};

export function recipeFit(eating: Profile[], ingredients: { name: string }[], perServing?: Nutrition | null): RecipeFit {
    // Flags from the numbers only ever say go easy (nutritionFlags.ts)
    const flags = eating.flatMap((p) => [...flagsFor(p, ingredients), ...nutritionFlags(p, perServing)]);
    const fit = fitFor(flags);
    if (fit !== 'conflict') return fit;
    const problems = problemsFor(eating);
    const blocking = flags.filter((f) => f.severity === 'allergy' || f.severity === 'avoid');
    // One swap per ingredient has to clear everything blocking about it
    const byIngredient = new Map<string, Tag[]>();
    for (const f of blocking) if (f.tag) byIngredient.set(f.ingredient, [...(byIngredient.get(f.ingredient) ?? []), f.tag]);
    const fixable = [...byIngredient].every(([ingredient, tags]) => {
        const group = swapGroupFor(ingredient);
        if (!group) return false;
        return reviewSwaps(ingredient, group.options, problems).some((r) => r.adds.length === 0 && tags.every((t) => r.clears.includes(t)));
    });
    return fixable ? 'swaps' : 'conflict';
}

export interface PersonGardenNote extends GardenNote {
    person: Profile & { isSelf?: boolean };
    condition: string;
}

/**
 * Garden notes for everyone whose conditions the viewer can see, by crop:
 * crops that suit their health, and ones to take care with.
 */
export function householdGardenNotes(profiles: (Profile & { isSelf?: boolean })[]): Map<string, PersonGardenNote[]> {
    const map = new Map<string, PersonGardenNote[]>();
    for (const person of profiles) {
        for (const condition of person.conditions) {
            for (const note of gardenNotes({ conditions: [condition] })) {
                map.set(note.cropKey, [...(map.get(note.cropKey) ?? []), { ...note, person, condition: conditionLabel(condition) }]);
            }
        }
    }
    return map;
}
