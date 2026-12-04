import { useState } from 'react';
import { Alert } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { addMeal, refreshMeals } from '../meals/mealsApi';
import { useSuggestions } from './suggestApi';
import type { Suggestion } from './suggestMath';
import { SuggestionList } from './SuggestionList';

/**
 * On the overview, when no dinner is planned today: the three best dinner
 * ideas for the household, with Plan it for book recipes.
 */
export function DinnerIdeas({ householdId, day, recent }: { householdId: string; day: string; recent: Set<string> }) {
    const suggestions = useSuggestions(householdId, { meal: 'dinner', recent });
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function plan(s: Suggestion) {
        setBusy(s.candidate.key);
        setError(null);
        try {
            await addMeal(householdId, { day, meal: 'dinner', recipeId: s.candidate.id, title: s.candidate.title, notes: null });
            await refreshMeals(householdId);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    if (!suggestions || suggestions.length === 0) return null;
    return (
        <section className="dinner-ideas" aria-label="Ideas for dinner">
            <h4 className="dinner-ideas__title">Ideas for dinner</h4>
            <SuggestionList householdId={householdId} suggestions={suggestions.slice(0, 3)} onPlan={(s) => void plan(s)} busyKey={busy} />
            {error && <Alert tone="error">{error}</Alert>}
        </section>
    );
}
