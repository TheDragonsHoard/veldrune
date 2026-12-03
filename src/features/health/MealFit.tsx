import { Link } from 'react-router-dom';
import type { RecipeIngredient } from '../kitchen/kitchenApi';
import { nutritionFlags } from '../nutrition/nutritionFlags';
import type { Nutrition } from '../nutrition/nutritionMath';
import type { MemberProfile } from './healthApi';
import { fitFor, flagsFor } from './rules';

interface Props {
    householdId: string;
    recipeId: string;
    ingredients: RecipeIngredient[];
    profiles: MemberProfile[];
    /** Nutrition per serving, for flags from the numbers. */
    perServing?: Nutrition | null;
}

/**
 * Under a planned meal: who it doesn't suit, with a link to the recipe set to
 * cook for them, where Swap adjusts it. Nothing shows when it suits everyone.
 */
export function MealFit({ householdId, recipeId, ingredients, profiles, perServing }: Props) {
    const results = profiles.map((p) => ({ person: p, fit: fitFor([...flagsFor(p, ingredients), ...nutritionFlags(p, perServing)]) }));
    const conflict = results.filter((r) => r.fit === 'conflict').map((r) => r.person);
    const caution = results.filter((r) => r.fit === 'caution').map((r) => r.person);
    if (!conflict.length && !caution.length) return null;
    const names = (list: MemberProfile[]) => list.map((p) => (p.isSelf ? 'you' : p.name)).join(', ');
    const fixFor = conflict.length ? conflict : caution;

    return (
        <span className="meal-fit">
            {conflict.length > 0 && <span className="fit-badge fit-badge--conflict">Not for {names(conflict)}</span>}
            {caution.length > 0 && <span className="fit-badge fit-badge--caution">Go easy: {names(caution)}</span>}
            <Link to={`/h/${householdId}/kitchen/${recipeId}?eating=${fixFor.map((p) => p.personId).join(',')}`} className="link meal-fit__link">
                See swaps
            </Link>
        </span>
    );
}
