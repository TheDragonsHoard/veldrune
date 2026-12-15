import { useState } from 'react';
import { Alert, Button } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { lookUpOnUsda, useAutoLookup } from './nutritionApi';
import { formatAmount, leadingNumber, nameKey, percentDV, type IngredientNutrition, type Nutrient, type RecipeNutrition } from './nutritionMath';
import { UsdaDialog } from './UsdaDialog';

interface Props {
    householdId: string;
    nutrition: RecipeNutrition;
    /** The household's own matches, by name key, to tell them from the built-in table. */
    ownNames: Set<string>;
    /** Swaps are being previewed, so the numbers include them. */
    swapped: boolean;
}

/** Label rows: indented ones are part of the row above. Sugars have no Daily Value. */
const ROWS: { nutrient: Nutrient; indent?: boolean }[] = [
    { nutrient: 'fat' },
    { nutrient: 'satFat', indent: true },
    { nutrient: 'carbs' },
    { nutrient: 'fiber', indent: true },
    { nutrient: 'sugar', indent: true },
    { nutrient: 'protein' },
    { nutrient: 'sodium' },
    { nutrient: 'potassium' },
];

const LABELS: Record<Nutrient, string> = {
    kcal: 'Calories',
    fat: 'Total fat',
    satFat: 'Saturated fat',
    carbs: 'Total carbohydrate',
    fiber: 'Dietary fiber',
    sugar: 'Total sugars',
    protein: 'Protein',
    sodium: 'Sodium',
    potassium: 'Potassium',
};

const PROBLEMS: Record<NonNullable<IngredientNutrition['problem']>, string> = {
    'not found': 'not in Veldrune\'s table',
    'no amount': 'no amount given',
    'unknown unit': 'that unit can\'t be weighed',
    'left out': 'not on USDA, or left out',
};

/**
 * Nutrition per serving, laid out like a food label with % Daily Value on the
 * FDA's 2,000-calorie reference (nutrition_phase43). Ingredients the built-in
 * table doesn't know can be looked up on USDA, and any ingredient's match can
 * be changed for the household.
 */
export function NutritionPanel({ householdId, nutrition, ownNames, swapped }: Props) {
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
    const n = nutrition.perServing;
    const total = nutrition.ingredients.length;
    const missing = nutrition.ingredients.filter((i) => i.problem === 'not found');
    const uncounted = nutrition.ingredients.filter((i) => i.problem !== null);
    const perServing = nutrition.servings !== null;
    // Unknown ingredients are looked up on USDA by themselves; the button is for trying again
    useAutoLookup(householdId, missing.map((i) => i.name));

    async function lookUp() {
        setBusy(true);
        setMessage(null);
        try {
            const r = await lookUpOnUsda(householdId, missing.map((i) => i.name));
            const parts = [];
            if (r.matched) parts.push(`found ${r.matched}`);
            if (r.none) parts.push(`${r.none} not on USDA`);
            if (r.failed.length) parts.push(`${r.failed.length} couldn't be looked up`);
            setMessage({ tone: r.error ? 'error' : r.matched ? 'success' : 'info', text: r.error ?? `USDA: ${parts.join(', ')}.` });
        } catch (err) {
            setMessage({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(false);
        }
    }

    if (total === 0) return null;

    return (
        <section className="nutrition" aria-labelledby="nutrition-title">
            <div className="folio__section-head">
                <h3 className="section-title" id="nutrition-title">
                    Nutrition
                </h3>
                <span className="muted">
                    {perServing ? `Per serving, serves ${nutrition.servings}` : 'The whole recipe (it doesn\'t say how many it serves)'}
                    {swapped ? ', with the swaps' : ''}
                </span>
            </div>

            <div className="nutrition__layout">
                <div className="nutrition__label">
                    <p className="nutrition__calories">
                        <span>Calories</span>
                        <strong>{formatAmount('kcal', n.kcal)}</strong>
                    </p>
                    <table className="nutrition__table">
                        <caption className="sr-only">
                            Nutrition {perServing ? 'per serving' : 'for the whole recipe'}
                        </caption>
                        <thead>
                            <tr>
                                <th scope="col">Nutrient</th>
                                <th scope="col">Amount</th>
                                {perServing && <th scope="col">% Daily Value</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {ROWS.map(({ nutrient, indent }) => {
                                const dv = perServing ? percentDV(nutrient, n[nutrient]) : null;
                                return (
                                    <tr key={nutrient} className={indent ? 'nutrition__row--part' : undefined}>
                                        <th scope="row">{LABELS[nutrient]}</th>
                                        <td>{formatAmount(nutrient, n[nutrient])}</td>
                                        {perServing && <td className="nutrition__dv">{dv === null ? '' : `${dv}%`}</td>}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    <p className="nutrition__note">
                        {perServing
                            ? 'The % Daily Value says how much a serving adds to a day of eating, on the 2,000 calories used for general advice.'
                            : 'Add how many it serves to the recipe to see a serving and its % Daily Value.'}
                    </p>
                </div>

                <div className="nutrition__sources">
                    <p className="nutrition__coverage">
                        Counted {total - uncounted.length} of {total} ingredient{total === 1 ? '' : 's'}.
                        {uncounted.length > 0 && ' The rest add nothing to these numbers.'}
                    </p>
                    {missing.length > 0 && (
                        <Button size="sm" variant="secondary" loading={busy} onClick={() => void lookUp()}>
                            Look up {missing.length} again on USDA
                        </Button>
                    )}
                    {message && <Alert tone={message.tone}>{message.text}</Alert>}
                    <details className="nutrition__details">
                        <summary>Where the numbers come from</summary>
                        <ul className="list-reset nutrition__ingredients">
                            {nutrition.ingredients.map((ing, index) => (
                                <li key={`${ing.name}-${index}`} className="nutrition__ingredient">
                                    <span className="nutrition__ingredient-text">
                                        <span>{amountAndName(ing)}</span>
                                        <span className="muted">{sourceText(ing)}</span>
                                    </span>
                                    {ing.grams !== 0 && (
                                        <UsdaDialog
                                            householdId={householdId}
                                            name={ing.name}
                                            current={ing.food ? ing.food.label : null}
                                            ownMatch={ownNames.has(nameKey(ing.name))}
                                        />
                                    )}
                                </li>
                            ))}
                        </ul>
                        <p className="nutrition__note">
                            Values per 100 g come from USDA FoodData Central (U.S. Department of Agriculture, Agricultural Research Service): Veldrune's own table of common ingredients, or a USDA food the household
                            chose. Amounts are weighed by the cup, spoon or piece, so brands and sizes can differ. Not medical advice.
                        </p>
                    </details>
                </div>
            </div>
        </section>
    );
}

/** "1½ cups Arborio rice", or "Salt, to taste" when the amount isn't a number. */
function amountAndName(ing: IngredientNutrition): string {
    if (!ing.quantity) return ing.name;
    return leadingNumber(ing.quantity) ? `${ing.quantity} ${ing.name}` : `${ing.name}, ${ing.quantity}`;
}

function sourceText(ing: IngredientNutrition): string {
    if (ing.problem === 'left out') return 'Not counted: not on USDA, or left out. Change to pick a food.';
    // The food it matched helps only when the unit is the trouble
    if (ing.problem) return `Not counted: ${PROBLEMS[ing.problem]}${ing.problem === 'unknown unit' && ing.food ? ` (${ing.food.label})` : ''}`;
    if (!ing.food) return 'Nothing to count';
    const grams = ing.grams !== null ? `${Math.round(ing.grams).toLocaleString('en-US')} g of ` : '';
    return `${grams}${ing.food.label}${ing.source === 'usda' ? ' (USDA)' : ''} · ${formatAmount('kcal', ing.nutrition?.kcal ?? 0)} cal`;
}
