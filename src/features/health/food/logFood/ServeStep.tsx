import { useState } from 'react';
import { Button, FormField, Input, Select } from '../../../../components/ui';
import { getErrorMessage } from '../../../../lib/auth';
import { emptyValues, formatValue, MEALS, MEAL_LABELS, scalePer100, scaleServings, type MealKey, type Values } from '../foodMath';
import { addFavorite, logFood } from '../foodApi';
import { plannedSource } from '../plannedFood';
import type { Pick } from './pick';

/**
 * How much of it, and a preview of the figures as they will be logged. Save
 * writes one entry; the numbers are the food's own values scaled here, so what
 * is recorded is what the person saw.
 */
export function ServeStep({
    picked,
    day,
    meal,
    onBack,
    onDone,
    onError,
}: {
    picked: Pick;
    day: string;
    meal: MealKey;
    onBack: () => void;
    onDone: () => void;
    onError: (message: string) => void;
}) {
    const [mealKey, setMealKey] = useState<MealKey>(picked.kind === 'planned' ? picked.choice.meal : meal);
    const [servings, setServings] = useState('1');
    const [grams, setGrams] = useState(() => {
        if (picked.kind === 'usda') return String(picked.detail.portions[0]?.grams ?? 100);
        if (picked.kind === 'custom' && picked.food.gramsPerServing) return String(picked.food.gramsPerServing);
        return '100';
    });
    const [portionLabel, setPortionLabel] = useState<string>(() =>
        picked.kind === 'usda' ? (picked.detail.portions[0]?.label ?? 'g') : '',
    );
    const [favorite, setFavorite] = useState(false);
    const [busy, setBusy] = useState(false);

    const servingCount = Number(servings);
    const gramsCount = Number(grams);

    const values: Values =
        picked.kind === 'usda'
            ? scalePer100(picked.detail.per100, Number.isFinite(gramsCount) && gramsCount > 0 ? gramsCount : 0)
            : picked.kind === 'custom'
              ? scaleServings(picked.food.values, Number.isFinite(servingCount) ? servingCount : 0)
              : picked.kind === 'recipe'
                ? scaleServings(picked.perServing, Number.isFinite(servingCount) ? servingCount : 0)
                : picked.kind === 'planned'
                  ? scaleServings(picked.choice.values ?? emptyValues(), Number.isFinite(servingCount) ? servingCount : 0)
                  : scaleServings(picked.entry.values, Number.isFinite(servingCount) ? servingCount : 0);

    const name =
        picked.kind === 'usda'
            ? picked.detail.description
            : picked.kind === 'custom'
              ? picked.food.name
              : picked.kind === 'recipe'
                ? picked.recipe.name
                : picked.kind === 'planned'
                  ? picked.choice.title
                  : picked.entry.description;

    const brand = picked.kind === 'usda' ? picked.detail.brand : picked.kind === 'custom' ? picked.food.brand : null;

    async function save() {
        setBusy(true);
        onError('');
        try {
            if (picked.kind === 'usda') {
                if (!(gramsCount > 0)) throw new Error('How many grams?');
                await logFood({
                    day,
                    meal: mealKey,
                    source: 'usda',
                    fdcId: picked.detail.fdcId,
                    description: name,
                    brand,
                    amount: gramsCount,
                    unit: portionLabel || 'g',
                    grams: gramsCount,
                    values,
                });
                if (favorite) {
                    await addFavorite({
                        name,
                        source: 'usda',
                        fdcId: picked.detail.fdcId,
                        customFoodId: null,
                        customRecipeId: null,
                        defaultAmount: gramsCount,
                        defaultUnit: portionLabel || 'g',
                    });
                }
            } else if (picked.kind === 'custom') {
                if (!(servingCount > 0)) throw new Error('How many servings?');
                await logFood({
                    day,
                    meal: mealKey,
                    source: 'custom',
                    customFoodId: picked.food.id,
                    description: name,
                    brand,
                    amount: servingCount,
                    unit: picked.food.servingUnit,
                    grams: picked.food.gramsPerServing ? picked.food.gramsPerServing * servingCount : null,
                    values,
                });
            } else if (picked.kind === 'recipe') {
                if (!(servingCount > 0)) throw new Error('How many servings?');
                await logFood({
                    day,
                    meal: mealKey,
                    source: 'recipe',
                    customRecipeId: picked.recipe.id,
                    description: name,
                    amount: servingCount,
                    unit: 'serving',
                    values,
                });
            } else if (picked.kind === 'planned') {
                if (!(servingCount > 0)) throw new Error('How many servings?');
                await logFood({
                    day,
                    meal: mealKey,
                    source: plannedSource(picked.choice),
                    description: name,
                    amount: servingCount,
                    unit: 'serving',
                    values,
                });
            } else {
                if (!(servingCount > 0)) throw new Error('How many servings?');
                await logFood({
                    day,
                    meal: mealKey,
                    source: picked.entry.source,
                    fdcId: picked.entry.fdcId,
                    customFoodId: picked.entry.customFoodId,
                    customRecipeId: picked.entry.customRecipeId,
                    description: name,
                    brand: picked.entry.brand,
                    amount: picked.entry.amount * servingCount,
                    unit: picked.entry.unit,
                    grams: picked.entry.grams ? picked.entry.grams * servingCount : null,
                    values,
                });
            }
            onDone();
        } catch (err) {
            onError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <div className="food-serve">
            <h3 className="food-subhead">{name}</h3>
            {brand && <p className="muted">{brand}</p>}
            {picked.kind === 'planned' && picked.choice.notes && <p className="muted">{picked.choice.notes}</p>}

            {picked.kind === 'usda' && (
                <div className="food-portions">
                    <p className="food-label" id="portion-label">
                        How much
                    </p>
                    <div className="food-chips" role="group" aria-labelledby="portion-label">
                        {picked.detail.portions.slice(0, 6).map((portion) => (
                            <button
                                key={portion.label}
                                type="button"
                                className="food-chip"
                                aria-pressed={portionLabel === portion.label}
                                onClick={() => {
                                    setPortionLabel(portion.label);
                                    setGrams(String(portion.grams));
                                }}
                            >
                                {portion.label}
                            </button>
                        ))}
                    </div>
                    <FormField label="Grams" htmlFor="foodGrams" hint="Or type the weight; every value is scaled from per 100 g">
                        <Input
                            id="foodGrams"
                            type="number"
                            min="1"
                            step="1"
                            inputMode="decimal"
                            value={grams}
                            onChange={(event) => {
                                setGrams(event.target.value);
                                setPortionLabel('g');
                            }}
                        />
                    </FormField>
                </div>
            )}

            {picked.kind !== 'usda' && (
                <FormField
                    label="Servings"
                    htmlFor="foodServings"
                    hint={
                        picked.kind === 'custom'
                            ? `1 serving is ${picked.food.servingAmount} ${picked.food.servingUnit}`
                            : picked.kind === 'planned' && !picked.choice.values
                              ? 'Planned as words (or a recipe without a serving count), so the numbers are left blank'
                              : undefined
                    }
                >
                    <Input
                        id="foodServings"
                        type="number"
                        min="0.1"
                        step="0.1"
                        inputMode="decimal"
                        value={servings}
                        onChange={(event) => setServings(event.target.value)}
                    />
                </FormField>
            )}

            <FormField label="Which meal" htmlFor="foodMeal">
                <Select id="foodMeal" value={mealKey} onChange={(event) => setMealKey(event.target.value as MealKey)}>
                    {MEALS.map((key) => (
                        <option key={key} value={key}>
                            {MEAL_LABELS[key]}
                        </option>
                    ))}
                </Select>
            </FormField>

            <dl className="food-figures">
                <div>
                    <dt>Calories</dt>
                    <dd>{formatValue('kcal', values.kcal)}</dd>
                </div>
                <div>
                    <dt>Protein</dt>
                    <dd>{formatValue('protein', values.protein)}</dd>
                </div>
                <div>
                    <dt>Carbs</dt>
                    <dd>{formatValue('carbs', values.carbs)}</dd>
                </div>
                <div>
                    <dt>Fat</dt>
                    <dd>{formatValue('fat', values.fat)}</dd>
                </div>
            </dl>

            {picked.kind === 'usda' && (
                <label className="med-check">
                    <input type="checkbox" checked={favorite} onChange={(event) => setFavorite(event.target.checked)} />
                    Keep in favourites
                </label>
            )}

            <div className="dialog__actions">
                <Button variant="ghost" onClick={onBack}>
                    Back
                </Button>
                <Button loading={busy} onClick={() => void save()}>
                    Add to {MEAL_LABELS[mealKey].toLowerCase()}
                </Button>
            </div>
        </div>
    );
}
