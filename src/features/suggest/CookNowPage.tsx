import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { queryClient } from '../../lib/queryClient';
import { HouseholdShell } from '../households/HouseholdShell';
import { addRecipeToShopping } from '../kitchen/kitchenApi';
import { summarizeShopping } from '../kitchen/shoppingSummary';
import { usePantry } from '../kitchen/usePantry';
import { addMeal, refreshMeals } from '../meals/mealsApi';
import { useSuggestions } from './suggestApi';
import { cookableNow, type MealKind, type Suggestion } from './suggestMath';
import { SuggestionList } from './SuggestionList';

/*
  What can I make right now? (Dec 4, 2026): recipes from the book and the
  recipe library ranked by how little is missing from the pantry and garden,
  for everyone eating (recipes that conflict with someone's diet, allergies
  or conditions are left out, as in suggestions). Presence only: amounts are
  compared on each recipe page and by Add to the list.
*/

export function CookNowPage() {
    return <HouseholdShell>{(household) => <CookNow householdId={household.id} />}</HouseholdShell>;
}

const MEALS: { key: MealKind | 'any'; label: string }[] = [
    { key: 'any', label: 'Any' },
    { key: 'breakfast', label: 'Breakfast' },
    { key: 'lunch', label: 'Lunch' },
    { key: 'dinner', label: 'Dinner' },
    { key: 'snack', label: 'Snack' },
];

const SHORT = [0, 1, 2, 3];

function localDay(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function CookNow({ householdId }: { householdId: string }) {
    // The meal and how much may be missing live in the address (?meal=dinner&short=1)
    const [params, setParams] = useSearchParams();
    const mealParam = params.get('meal');
    const meal = MEALS.some((m) => m.key === mealParam && m.key !== 'any') ? (mealParam as MealKind) : undefined;
    const shortParam = Number(params.get('short'));
    const short = params.has('short') && SHORT.includes(shortParam) ? shortParam : 2;

    const pantry = usePantry(householdId);
    const suggestions = useSuggestions(householdId, { meal });
    const [busy, setBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

    function setParam(key: string, value: string | null) {
        const next = new URLSearchParams(params);
        if (value === null) next.delete(key);
        else next.set(key, value);
        setParams(next, { replace: true });
    }

    async function act(s: Suggestion, action: () => Promise<string>) {
        setBusy(s.candidate.key);
        setNotice(null);
        try {
            setNotice({ tone: 'success', text: await action() });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    const shop = (s: Suggestion) =>
        void act(s, async () => {
            const result = await addRecipeToShopping(s.candidate.id, null);
            await queryClient.invalidateQueries({ queryKey: ['shopping', householdId] });
            return summarizeShopping(s.candidate.title, result);
        });

    const plan = (s: Suggestion) =>
        void act(s, async () => {
            await addMeal(householdId, { day: localDay(), meal: meal ?? 'dinner', recipeId: s.candidate.id, title: s.candidate.title, notes: null });
            await refreshMeals(householdId);
            return `${s.candidate.title} is planned for ${meal ?? 'dinner'} today.`;
        });

    const inStock = pantry.items.filter((i) => i.quantity > 0).length;
    const now = suggestions ? cookableNow(suggestions, short) : null;
    const ready = now?.filter((s) => s.missing.length === 0) ?? [];
    const close = now?.filter((s) => s.missing.length > 0) ?? [];

    return (
        <Card elevated>
            <Stack gap="lg">
                <header className="page-heading">
                    <p className="eyebrow">Kitchen</p>
                    <h2>What can I make?</h2>
                    <p className="muted">
                        Recipes from your book and the recipe library, checked against the pantry and what's ready in the garden,
                        for everyone in the household. Salt, pepper and oil are taken as given. Amounts aren't compared here; each
                        recipe page shows exactly what's short.
                    </p>
                </header>

                <div className="cook-now__filters">
                    <div className="cook-now__filter" role="group" aria-label="Meal">
                        <span className="cook-now__filter-label">Meal</span>
                        {MEALS.map((m) => (
                            <Button
                                key={m.key}
                                size="sm"
                                variant={(meal ?? 'any') === m.key ? 'primary' : 'ghost'}
                                aria-pressed={(meal ?? 'any') === m.key}
                                onClick={() => setParam('meal', m.key === 'any' ? null : m.key)}
                            >
                                {m.label}
                            </Button>
                        ))}
                    </div>
                    <div className="cook-now__filter" role="group" aria-label="Missing at most">
                        <span className="cook-now__filter-label">Missing at most</span>
                        {SHORT.map((n) => (
                            <Button
                                key={n}
                                size="sm"
                                variant={short === n ? 'primary' : 'ghost'}
                                aria-pressed={short === n}
                                onClick={() => setParam('short', n === 2 ? null : String(n))}
                            >
                                {n === 0 ? 'Nothing' : String(n)}
                            </Button>
                        ))}
                    </div>
                </div>

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

                {!pantry.loading && inStock === 0 ? (
                    <Alert tone="info">
                        Nothing is in the pantry in Veldrune yet, so every recipe is missing something.{' '}
                        <Link className="link" to={`/h/${householdId}/pantry`}>
                            Add what you have
                        </Link>{' '}
                        (scanning barcodes or a receipt is quickest) and this fills in.
                    </Alert>
                ) : null}

                {!now ? (
                    <div className="center">
                        <Spinner size="lg" />
                    </div>
                ) : (
                    <>
                        <section className="cook-now__section" aria-labelledby="cook-ready">
                            <h3 id="cook-ready" className="chore-group__label">
                                Ready to make ({ready.length})
                            </h3>
                            {ready.length > 0 ? (
                                <SuggestionList householdId={householdId} suggestions={ready} onPlan={meal ? plan : undefined} busyKey={busy} />
                            ) : (
                                <p className="muted">Nothing has everything in the pantry yet.</p>
                            )}
                        </section>
                        {short > 0 && (
                            <section className="cook-now__section" aria-labelledby="cook-close">
                                <h3 id="cook-close" className="chore-group__label">
                                    Missing {short === 1 ? 'one thing' : `up to ${short} things`} ({close.length})
                                </h3>
                                {close.length > 0 ? (
                                    <SuggestionList householdId={householdId} suggestions={close} onShop={shop} busyKey={busy} />
                                ) : (
                                    <p className="muted">Nothing is that close. Try allowing more missing, or add recipes to the book.</p>
                                )}
                            </section>
                        )}
                    </>
                )}
            </Stack>
        </Card>
    );
}
