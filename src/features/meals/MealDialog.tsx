import * as Dialog from '@radix-ui/react-dialog';
import { useMemo, useState, type FormEvent } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useRecipeRows } from '../kitchen/useRecipeRows';
import { formatDay, MEAL_LABELS, MEALS, type Meal, type PlannedMeal } from './mealMath';
import { addMeal, refreshMeals, updateMeal } from './mealsApi';

interface MealDialogProps {
    householdId: string;
    day: string;
    meal: Meal;
    /** Editing this one; adding when left out. */
    item?: PlannedMeal;
    /** "Add another meal": the meals the day doesn't show yet. */
    choices?: Meal[];
    /** The button's text, when adding; "Add" by default. */
    addLabel?: string;
}

/** Adding or editing a planned meal. Used by the Meals page and the overview. */
export function MealDialog({ householdId, day, meal, item, choices, addLabel = 'Add' }: MealDialogProps) {
    const [open, setOpen] = useState(false);
    const trigger = item ? (
        <Button variant="ghost" size="sm">
            Edit
        </Button>
    ) : choices ? (
        <Button variant="ghost" size="sm" className="meals-day__more">
            + Another meal
        </Button>
    ) : (
        <Button variant="secondary" size="sm">
            {addLabel}
        </Button>
    );

    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">
                        {item ? `Edit ${item.title}` : choices ? `Another meal on ${formatDay(day)}` : `${MEAL_LABELS[meal]} on ${formatDay(day)}`}
                    </Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Pick a recipe from the book, or just type what it is: takeout, leftovers, out with friends.
                    </Dialog.Description>
                    {open && (
                        <MealForm
                            householdId={householdId}
                            day={day}
                            meal={meal}
                            item={item}
                            choices={choices}
                            onDone={() => setOpen(false)}
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

interface MealFormProps extends MealDialogProps {
    onDone: () => void;
}

/** How many matching recipes to offer under the box. */
const MAX_MATCHES = 6;

function MealForm({ householdId, day, meal, item, choices, onDone }: Omit<MealFormProps, 'addLabel'>) {
    // The recipe book loads when the form opens, not with every page that has the button
    const { recipes } = useRecipeRows(householdId);
    const [mealChoice, setMealChoice] = useState<Meal>(item?.meal ?? meal);
    const [dayChoice, setDayChoice] = useState(item?.day ?? day);
    const [text, setText] = useState(item && !item.recipe_id ? item.title : '');
    const [recipe, setRecipe] = useState<{ id: string; title: string } | null>(
        item?.recipe_id ? { id: item.recipe_id, title: item.title } : null,
    );
    const [notes, setNotes] = useState(item?.notes ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const matches = useMemo(() => {
        const q = text.trim().toLowerCase();
        const sorted = [...recipes].sort((a, b) => a.title.localeCompare(b.title));
        return (q ? sorted.filter((r) => r.title.toLowerCase().includes(q)) : sorted).slice(0, MAX_MATCHES);
    }, [recipes, text]);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const title = recipe?.title ?? text.trim();
        if (!title) {
            setError('Pick a recipe or type what the meal is.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            const input = { day: dayChoice, meal: mealChoice, recipeId: recipe?.id ?? null, title, notes: notes || null };
            if (item) await updateMeal(item.id, input);
            else await addMeal(householdId, input);
            await refreshMeals(householdId);
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    const mealOptions = item ? MEALS : (choices ?? [meal]);

    return (
        <form onSubmit={(e) => void handleSubmit(e)}>
            <Stack gap="md">
                {(mealOptions.length > 1 || item) && (
                    <div className="chore-form__grid">
                        <FormField label="Meal" htmlFor="mealChoice">
                            <select id="mealChoice" className="input" value={mealChoice} onChange={(e) => setMealChoice(e.target.value as Meal)}>
                                {mealOptions.map((m) => (
                                    <option key={m} value={m}>
                                        {MEAL_LABELS[m]}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        {item && (
                            <FormField label="Day" htmlFor="mealDay">
                                <Input id="mealDay" type="date" value={dayChoice} onChange={(e) => setDayChoice(e.target.value)} required />
                            </FormField>
                        )}
                    </div>
                )}

                {recipe ? (
                    <div className="meals-chosen">
                        <span>
                            Recipe: <strong>{recipe.title}</strong>
                        </span>
                        <Button type="button" variant="ghost" size="sm" onClick={() => setRecipe(null)}>
                            Change
                        </Button>
                    </div>
                ) : (
                    <Stack gap="sm">
                        <FormField label="Recipe or note" htmlFor="mealText" hint="Type to search the recipe book, or keep what you typed as a note.">
                            <Input
                                id="mealText"
                                value={text}
                                maxLength={120}
                                autoComplete="off"
                                placeholder="Tacos, leftovers, pizza night…"
                                onChange={(e) => setText(e.target.value)}
                            />
                        </FormField>
                        {matches.length > 0 && (
                            <ul className="list-reset meals-matches" aria-label="Matching recipes">
                                {matches.map((r) => (
                                    <li key={r.id}>
                                        <button type="button" className="meals-match" onClick={() => setRecipe({ id: r.id, title: r.title })}>
                                            {r.title}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Stack>
                )}

                <FormField label="Notes" htmlFor="mealNotes" hint="Optional, like who's cooking or what to thaw.">
                    <Input id="mealNotes" value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} />
                </FormField>

                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button type="button" variant="secondary">
                            Cancel
                        </Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        {item ? 'Save' : recipe ? 'Add recipe' : 'Add'}
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
