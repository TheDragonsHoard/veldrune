import * as Dialog from '@radix-ui/react-dialog';
import { useMemo, useState } from 'react';
import { Alert, Button, DialogCloseButton, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatCents } from '../../lib/money';
import { formatDay, MEAL_LABELS, type Meal } from '../meals/mealMath';
import { addMeal, refreshMeals } from '../meals/mealsApi';
import { useSuggestions } from './suggestApi';
import { fillSlots, suitsMeal, type MealKind, type Suggestion } from './suggestMath';
import { SuggestionList } from './SuggestionList';

interface SlotProps {
    householdId: string;
    day: string;
    meal: Meal;
    /** Book recipes already planned this week, to vary the menu. */
    recent: Set<string>;
}

/** "Suggest" on an empty meal: the best few recipes for it, planned in one tap. */
export function SuggestMealDialog({ householdId, day, meal, recent }: SlotProps) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button size="sm" variant="ghost" aria-label={`Suggest ${MEAL_LABELS[meal].toLowerCase()} for ${formatDay(day)}`}>
                    Suggest
                </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">
                        {MEAL_LABELS[meal]} ideas for {formatDay(day)}
                    </Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Recipes that suit everyone, best value and best for you first: what's in the pantry, on sale or in the garden, and good nutrition.
                    </Dialog.Description>
                    {open && <SlotSuggestions householdId={householdId} day={day} meal={meal} recent={recent} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function SlotSuggestions({ householdId, day, meal, recent, onDone }: SlotProps & { onDone: () => void }) {
    const suggestions = useSuggestions(householdId, { meal, recent });
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function plan(s: Suggestion) {
        setBusy(s.candidate.key);
        setError(null);
        try {
            await addMeal(householdId, { day, meal, recipeId: s.candidate.id, title: s.candidate.title, notes: null });
            await refreshMeals(householdId);
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(null);
        }
    }

    return (
        <Stack gap="md">
            {error && <Alert tone="error">{error}</Alert>}
            {!suggestions ? (
                <div className="center">
                    <Spinner />
                </div>
            ) : suggestions.length === 0 ? (
                <p className="muted">Nothing in the book suits this meal and everyone eating yet. Find recipes in the Kitchen to add some.</p>
            ) : (
                <SuggestionList householdId={householdId} suggestions={suggestions.slice(0, 6)} onPlan={(s) => void plan(s)} busyKey={busy} />
            )}
            <div className="dialog__actions">
                <Dialog.Close asChild>
                    <Button variant="secondary">Close</Button>
                </Dialog.Close>
            </div>
        </Stack>
    );
}

interface WeekProps {
    householdId: string;
    /** Empty slots from today on, in order. */
    slots: { day: string; meal: Meal }[];
    recent: Set<string>;
}

/** "Suggest the week": fills the empty slots from the book, previewed first. */
export function SuggestWeekDialog({ householdId, slots, recent }: WeekProps) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button variant="secondary" disabled={slots.length === 0}>
                    Suggest the week
                </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Suggest the week</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Fills the empty meals from today on with recipes from the book that suit everyone, without repeats. Untick any you don't want.
                    </Dialog.Description>
                    {open && <WeekPlan householdId={householdId} slots={slots} recent={recent} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function WeekPlan({ householdId, slots, recent, onDone }: WeekProps & { onDone: () => void }) {
    const suggestions = useSuggestions(householdId, { recent, library: false });
    const plan = useMemo(() => {
        if (!suggestions) return null;
        const byMeal = Object.fromEntries(
            (['breakfast', 'lunch', 'dinner', 'snack'] as MealKind[]).map((m) => [m, suggestions.filter((s) => suitsMeal(s.candidate, m))]),
        ) as Record<MealKind, Suggestion[]>;
        return fillSlots(slots, byMeal, recent);
    }, [suggestions, slots, recent]);
    const [skipped, setSkipped] = useState<Set<string>>(() => new Set());
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const chosen = (plan ?? []).filter((p) => !skipped.has(`${p.day}:${p.meal}`));
    const total = chosen.reduce((sum, p) => sum + (p.suggestion.costPerServing ?? 0), 0);
    const priced = chosen.every((p) => p.suggestion.costPerServing !== null);

    function toggle(key: string) {
        setSkipped((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    }

    async function save() {
        setBusy(true);
        setError(null);
        try {
            for (const p of chosen) {
                await addMeal(householdId, { day: p.day, meal: p.meal, recipeId: p.suggestion.candidate.id, title: p.suggestion.candidate.title, notes: null });
            }
            await refreshMeals(householdId);
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            await refreshMeals(householdId);
        } finally {
            setBusy(false);
        }
    }

    if (!plan) {
        return (
            <div className="center">
                <Spinner />
            </div>
        );
    }

    return (
        <Stack gap="md">
            {plan.length === 0 ? (
                <p className="muted">The book has nothing that suits these meals and everyone eating. Find recipes in the Kitchen to add some.</p>
            ) : (
                <ul className="list-reset week-plan">
                    {plan.map((p) => {
                        const key = `${p.day}:${p.meal}`;
                        return (
                            <li key={key}>
                                <label className="week-plan__row">
                                    <input type="checkbox" checked={!skipped.has(key)} onChange={() => toggle(key)} />
                                    <span className="week-plan__when">
                                        {formatDay(p.day)} · {MEAL_LABELS[p.meal]}
                                    </span>
                                    <span className="week-plan__what">
                                        <strong>{p.suggestion.candidate.title}</strong>
                                        <span className="muted">{p.suggestion.reasons.slice(0, 3).join(' · ')}</span>
                                    </span>
                                </label>
                            </li>
                        );
                    })}
                </ul>
            )}
            {chosen.length > 0 && priced && (
                <p className="muted">
                    About {formatCents(total)} a person {chosen.length === 1 ? 'for this meal' : `for these ${chosen.length} meals`}, counting what's in the pantry as paid for.
                </p>
            )}
            {error && <Alert tone="error">{error}</Alert>}
            <div className="dialog__actions">
                <Dialog.Close asChild>
                    <Button variant="secondary">Cancel</Button>
                </Dialog.Close>
                <Button loading={busy} disabled={chosen.length === 0} onClick={() => void save()}>
                    Plan {chosen.length} meal{chosen.length === 1 ? '' : 's'}
                </Button>
            </div>
        </Stack>
    );
}
