import { useState } from 'react';
import { Alert, Button } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { localDay } from '../../../lib/dates';
import { useMyProfile } from '../healthApi';
import { useHealthSettings } from '../healthSettingsApi';
import { showTargets } from '../safety';
import { logFood, useFoodWeek, type LoggedEntry } from './foodApi';
import { describeAmount, formatValue, MEAL_LABELS, weekStart, type MealKey } from './foodMath';
import { suggestFoods, swapSuggestion, type FoodSuggestion, type SuggestionEntry } from './suggestFoods';

/** The fields the maths needs, taken from a row that has more. */
function toSuggestion(entry: LoggedEntry): SuggestionEntry {
    return {
        day: entry.day,
        meal: entry.meal,
        description: entry.description,
        brand: entry.brand,
        amount: entry.amount,
        unit: entry.unit,
        source: entry.source,
        fdcId: entry.fdcId,
        customFoodId: entry.customFoodId,
        customRecipeId: entry.customRecipeId,
        values: { kcal: entry.values.kcal, protein: entry.values.protein, fiber: entry.values.fiber },
    };
}

/**
 * Worth adding (part 4 of the health build).
 *
 * Two foods from the person's own week, each with its reason, and at most one
 * swap between two things they already logged. Everything comes from the log
 * and the person's own targets and diets; nothing is sent anywhere.
 *
 * It only ever offers to add. There is no "cut back", no score and no grade,
 * and a food that conflicts with an allergy or an avoid is never shown.
 */
export function FoodSuggestions() {
    const today = localDay(new Date());
    const { days } = useFoodWeek(weekStart(today));
    const { data: profile } = useMyProfile();
    const { settings } = useHealthSettings();
    const [busyKey, setBusyKey] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const entries = [...days.values()].flat();
    const byKey = new Map<string, LoggedEntry>();
    for (const row of entries) byKey.set(`${row.description.trim().toLowerCase()}|${row.unit.trim().toLowerCase()}`, row);

    if (!profile) return null;

    const targets = showTargets(settings) && settings ? settings.targets : null;
    const suggestions = suggestFoods({ entries: entries.map(toSuggestion), profile, targets });
    const swap = swapSuggestion(entries.map(toSuggestion), profile);
    if (suggestions.length === 0 && !swap) return null;

    async function add(suggestion: FoodSuggestion) {
        const original = byKey.get(suggestion.key);
        if (!original) return;
        setBusyKey(suggestion.key);
        setError(null);
        setNotice(null);
        try {
            await logFood({
                day: today,
                meal: suggestion.meal as MealKey,
                source: original.source,
                fdcId: original.fdcId,
                customFoodId: original.customFoodId,
                customRecipeId: original.customRecipeId,
                description: original.description,
                brand: original.brand,
                amount: original.amount,
                unit: original.unit,
                grams: original.grams,
                values: original.values,
            });
            const meal = MEAL_LABELS[suggestion.meal as MealKey] ?? 'day';
            setNotice(`Added ${original.description} to today’s ${meal.toLowerCase()}.`);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusyKey(null);
        }
    }

    return (
        <section className="food-suggest" aria-labelledby="food-suggest-title">
            <h3 id="food-suggest-title" className="food-suggest__title">
                Worth adding
            </h3>
            <p className="muted food-suggest__sub">
                From your own log this week, and what fits what you have recorded. Nothing here is scored.
            </p>

            {error && <Alert tone="error">{error}</Alert>}
            {notice && (
                <p className="food-suggest__notice" role="status">
                    {notice}
                </p>
            )}

            <ul className="list-reset food-suggest__list">
                {suggestions.map((suggestion) => (
                    <li key={suggestion.key} className="food-suggest__row">
                        <div className="food-suggest__body">
                            <p className="food-suggest__name">{suggestion.description}</p>
                            <p className="muted food-suggest__meta">
                                {describeAmount(suggestion.amount, suggestion.unit)} ·{' '}
                                {formatValue('kcal', suggestion.values.kcal)}
                            </p>
                            <details className="food-suggest__why">
                                <summary>Why this</summary>
                                <ul className="list-reset food-suggest__reasons">
                                    {suggestion.reasons.map((reason) => (
                                        <li key={reason} className="muted">
                                            {reason}
                                        </li>
                                    ))}
                                </ul>
                            </details>
                        </div>
                        <Button
                            size="sm"
                            variant="secondary"
                            loading={busyKey === suggestion.key}
                            onClick={() => void add(suggestion)}
                        >
                            Add to {MEAL_LABELS[suggestion.meal as MealKey]?.toLowerCase() ?? 'today'}
                        </Button>
                    </li>
                ))}
            </ul>

            {swap && (
                <p className="food-suggest__swap">
                    {swap.line}. <span className="muted">{swap.detail}</span>
                </p>
            )}
        </section>
    );
}
