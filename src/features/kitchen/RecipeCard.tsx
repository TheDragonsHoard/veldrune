import { Link } from 'react-router-dom';
import { DIET_LABELS, formatMinutes } from './categories';
import { totalMinutes, type Recipe } from './kitchenApi';
import { courseLabelOf, cuisineLabelOf, monogramOf } from './recipeUtils';
import { RECIPE_FIT_LABELS, type RecipeFit } from '../health/tailor';
import { formatAmount } from '../nutrition/nutritionMath';

const FIT_TONE: Record<RecipeFit, string> = { fits: 'fits', caution: 'caution', swaps: 'caution', conflict: 'conflict' };

interface RecipeCardProps {
    householdId: string;
    recipe: Recipe;
    photoUrl: string | null;
    commentCount: number;
    /** How many household "we made it" photos the recipe has. */
    madeCount?: number;
    /** How it sits with who's eating, when anyone has needs recorded. */
    fit?: RecipeFit;
    /** The ?eating= choice, carried to the recipe page. */
    eating?: string | null;
    /** Calories per serving, when the recipe says how many it serves. */
    kcal?: number;
}

export function RecipeCard({ householdId, recipe, photoUrl, commentCount, madeCount = 0, fit, eating, kcal }: RecipeCardProps) {
    const time = formatMinutes(totalMinutes(recipe));
    const cuisine = cuisineLabelOf(recipe);
    const facts = [time, recipe.servings ? `Serves ${recipe.servings}` : null, kcal !== undefined ? `${formatAmount('kcal', kcal)} cal a serving` : null].filter(Boolean);

    return (
        <Link to={`/h/${householdId}/kitchen/${recipe.id}${eating != null ? `?eating=${eating}` : ''}`} className="plate">
            <div className="plate__image">
                {photoUrl ? (
                    <img src={photoUrl} alt="" loading="lazy" />
                ) : (
                    <span className="plate__monogram" aria-hidden="true">
                        {monogramOf(recipe.title)}
                    </span>
                )}
                {recipe.status === 'house' && <span className="plate__seal">House recipe</span>}
            </div>

            <div className="plate__body">
                <span className="plate__kicker">
                    {courseLabelOf(recipe)}
                    {cuisine && <> · {cuisine}</>}
                </span>
                <span className="plate__title">{recipe.title}</span>
                {recipe.description && <span className="plate__description">{recipe.description}</span>}

                <span className="plate__footer">
                    {facts.length > 0 && <span className="plate__facts">{facts.join(' · ')}</span>}
                    {fit && fit !== 'fits' && <span className={`fit-badge fit-badge--${FIT_TONE[fit]}`}>{RECIPE_FIT_LABELS[fit]}</span>}
                    {recipe.diets.length > 0 && (
                        <span className="plate__diets">
                            {recipe.diets.map((d) => (
                                <span key={d} className="diet-mark">
                                    {DIET_LABELS[d]}
                                </span>
                            ))}
                        </span>
                    )}
                    {(recipe.based_on_id || commentCount > 0 || madeCount > 0) && (
                        <span className="plate__notes">
                            {recipe.based_on_id && <span>Variation</span>}
                            {madeCount > 0 && (
                                <span>
                                    Made {madeCount === 1 ? 'once' : madeCount === 2 ? 'twice' : `${madeCount} times`}
                                </span>
                            )}
                            {commentCount > 0 && (
                                <span>
                                    {commentCount} comment{commentCount === 1 ? '' : 's'}
                                </span>
                            )}
                        </span>
                    )}
                </span>
            </div>
        </Link>
    );
}
