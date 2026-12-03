import * as Dialog from '@radix-ui/react-dialog';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '../../components/icons';
import { Alert, Button, Card, FormField, IconButton, Input, Spinner, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { HouseholdShell } from '../households/HouseholdShell';
import type { Recipe } from '../kitchen/kitchenApi';
import { useRecipeRows } from '../kitchen/useRecipeRows';
import type { Store } from '../shopping/shoppingApi';
import { useShopping } from '../shopping/useShopping';
import {
    addDays,
    MEAL_LABELS,
    MEALS,
    mealsForDay,
    otherMeals,
    plannedFor,
    recipesToShop,
    toIso,
    WEEKDAY_NAMES,
    weekDays,
    weekFromParam,
    weekLabel,
    weekStart,
    type Meal,
    type MealSlots,
    type PlannedMeal,
} from './mealMath';
import { addMeal, deleteMeal, refreshMeals, saveMealSlots, shopForRecipes, updateMeal, useMeals } from './mealsApi';

export function MealsPage() {
    return <HouseholdShell>{(household) => <MealsBoard householdId={household.id} />}</HouseholdShell>;
}

function formatDay(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * Meals (owner, Dec 2, 2026): plan the week's meals. Everyone can plan. The
 * household picks which meals get planned on which days; any day can take an
 * extra one. Recipes come from the book and feed the shopping list; anything
 * else is a note. The week lives in ?week=, so refreshing keeps it.
 */
function MealsBoard({ householdId }: { householdId: string }) {
    const confirm = useConfirm();
    const [params, setParams] = useSearchParams();
    const today = toIso(new Date());
    const start = weekFromParam(params.get('week'), today);
    const days = weekDays(start);
    const end = days[6];

    const { meals, slots, loading, error } = useMeals(householdId, start, end);
    const { recipes } = useRecipeRows(householdId);
    const { stores } = useShopping(householdId);
    const [actionError, setActionError] = useState<string | null>(null);

    function goToWeek(next: string) {
        setParams(next === weekStart(today) ? {} : { week: next }, { replace: true });
    }

    async function remove(item: PlannedMeal) {
        if (!(await confirm(`Remove ${item.title} from ${MEAL_LABELS[item.meal].toLowerCase()} on ${formatDay(item.day)}?`))) return;
        setActionError(null);
        try {
            await deleteMeal(item.id);
            await refreshMeals(householdId);
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    }

    const toShop = recipesToShop(meals, today);

    return (
        <Stack gap="lg">
            <Card elevated>
                <Stack gap="md">
                    <header className="page-heading">
                        <p className="eyebrow">Kitchen</p>
                        <h2>Meal plan</h2>
                        <p className="muted">Plan the week together. Recipes from the book can go straight onto the shopping list.</p>
                    </header>

                    <div className="meals-toolbar">
                        <div className="meals-week" role="group" aria-label="Week">
                            <IconButton label="Previous week" icon={<ChevronLeftIcon />} size="sm" onClick={() => goToWeek(addDays(start, -7))} />
                            <span className="meals-week__label" aria-live="polite">
                                {weekLabel(start)}
                            </span>
                            <IconButton label="Next week" icon={<ChevronRightIcon />} size="sm" onClick={() => goToWeek(addDays(start, 7))} />
                            {start !== weekStart(today) && (
                                <Button variant="ghost" size="sm" onClick={() => goToWeek(weekStart(today))}>
                                    This week
                                </Button>
                            )}
                        </div>
                        <div className="row">
                            <ShopWeekDialog householdId={householdId} recipeIds={toShop} stores={stores} />
                            <SlotsDialog householdId={householdId} slots={slots} />
                        </div>
                    </div>
                </Stack>
            </Card>

            {(error || actionError) && <Alert tone="error">{error ?? actionError}</Alert>}

            {loading ? (
                <div className="center">
                    <Spinner />
                </div>
            ) : (
                <ol className="meals-days list-reset">
                    {days.map((day) => (
                        <DayCard
                            key={day}
                            householdId={householdId}
                            day={day}
                            isToday={day === today}
                            slots={slots}
                            meals={meals}
                            recipes={recipes}
                            onRemove={(item) => void remove(item)}
                        />
                    ))}
                </ol>
            )}
        </Stack>
    );
}

interface DayCardProps {
    householdId: string;
    day: string;
    isToday: boolean;
    slots: MealSlots;
    meals: PlannedMeal[];
    recipes: Recipe[];
    onRemove: (item: PlannedMeal) => void;
}

function DayCard({ householdId, day, isToday, slots, meals, recipes, onRemove }: DayCardProps) {
    const shown = mealsForDay(day, slots, meals);
    const extra = otherMeals(shown);

    return (
        <li className={cn('meals-day', isToday && 'meals-day--today')}>
            <h3 className="meals-day__title">
                {formatDay(day)}
                {isToday && <span className="pill">Today</span>}
            </h3>

            {shown.length === 0 && <p className="muted meals-day__empty">No meals planned on {WEEKDAY_NAMES[new Date(`${day}T00:00:00`).getDay()]}s.</p>}

            {shown.map((meal) => {
                const items = plannedFor(meals, day, meal);
                return (
                    <section key={meal} className="meals-slot" aria-label={`${MEAL_LABELS[meal]}, ${formatDay(day)}`}>
                        <div className="meals-slot__head">
                            <h4 className="meals-slot__label">{MEAL_LABELS[meal]}</h4>
                            <MealDialog householdId={householdId} day={day} meal={meal} recipes={recipes} />
                        </div>
                        {items.length === 0 ? (
                            <p className="muted meals-slot__empty">Nothing yet</p>
                        ) : (
                            <ul className="list-reset meals-slot__items">
                                {items.map((item) => (
                                    <li key={item.id} className="meals-item">
                                        <span className="meals-item__text">
                                            {item.recipe_id ? (
                                                <Link to={`/h/${householdId}/kitchen/${item.recipe_id}`} className="meals-item__title link">
                                                    {item.title}
                                                </Link>
                                            ) : (
                                                <span className="meals-item__title">{item.title}</span>
                                            )}
                                            {item.notes && <span className="muted meals-item__notes">{item.notes}</span>}
                                        </span>
                                        <span className="meals-item__actions">
                                            <MealDialog householdId={householdId} day={day} meal={meal} recipes={recipes} item={item} />
                                            <IconButton label={`Remove ${item.title}`} icon={<CloseIcon />} size="sm" onClick={() => onRemove(item)} />
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                );
            })}

            {extra.length > 0 && <MealDialog householdId={householdId} day={day} meal={extra[0]} recipes={recipes} choices={extra} />}
        </li>
    );
}

interface MealDialogProps {
    householdId: string;
    day: string;
    meal: Meal;
    recipes: Recipe[];
    /** Editing this one; adding when left out. */
    item?: PlannedMeal;
    /** "Add another meal": the meals the day doesn't show yet. */
    choices?: Meal[];
}

function MealDialog({ householdId, day, meal, recipes, item, choices }: MealDialogProps) {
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
            Add
        </Button>
    );

    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog">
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
                            recipes={recipes}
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

function MealForm({ householdId, day, meal, recipes, item, choices, onDone }: MealFormProps) {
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

/** "Add this week's recipes to shopping": everything the planned recipes need and the pantry hasn't got. */
function ShopWeekDialog({ householdId, recipeIds, stores }: { householdId: string; recipeIds: string[]; stores: Store[] }) {
    const [open, setOpen] = useState(false);
    const [storeId, setStoreId] = useState('');
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function handleShop() {
        setBusy(true);
        setError(null);
        try {
            const r = await shopForRecipes(recipeIds, storeId || null);
            const parts = [`${r.added} item${r.added === 1 ? '' : 's'} added`];
            if (r.partlyStocked) parts.push(`${r.partlyStocked} only partly in the pantry`);
            if (r.inPantry) parts.push(`${r.inPantry} already in the pantry`);
            if (r.alreadyListed) parts.push(`${r.alreadyListed} already on the list`);
            setResult(`From ${r.recipes} recipe${r.recipes === 1 ? '' : 's'}: ${parts.join(', ')}.`);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Dialog.Root
            open={open}
            onOpenChange={(next) => {
                setOpen(next);
                if (!next) {
                    setResult(null);
                    setError(null);
                }
            }}
        >
            <Dialog.Trigger asChild>
                <Button disabled={recipeIds.length === 0}>Shop for this week</Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog">
                    <Dialog.Title className="dialog__title">Shop for this week</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Adds what {recipeIds.length === 1 ? 'the planned recipe needs' : `the ${recipeIds.length} planned recipes need`} from today on,
                        skipping what's in the pantry or already on the list. Notes like takeout aren't shopped for.
                    </Dialog.Description>
                    <Stack gap="md">
                        {!result && (
                            <FormField label="Store" htmlFor="mealStore" hint="Optional">
                                <select id="mealStore" className="input" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                                    <option value="">Any store</option>
                                    {stores.map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.name}
                                        </option>
                                    ))}
                                </select>
                            </FormField>
                        )}
                        {result && <Alert tone="success">{result}</Alert>}
                        {error && <Alert tone="error">{error}</Alert>}
                        <div className="dialog__actions">
                            {result ? (
                                <>
                                    <Link to={`/h/${householdId}/shopping`} className="btn btn--secondary btn--md">
                                        Open the list
                                    </Link>
                                    <Dialog.Close asChild>
                                        <Button>Done</Button>
                                    </Dialog.Close>
                                </>
                            ) : (
                                <>
                                    <Dialog.Close asChild>
                                        <Button variant="secondary">Cancel</Button>
                                    </Dialog.Close>
                                    <Button loading={busy} onClick={() => void handleShop()}>
                                        Add to shopping
                                    </Button>
                                </>
                            )}
                        </div>
                    </Stack>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

/** "Meals to plan": which meals get a place on which weekdays, for the whole household. */
function SlotsDialog({ householdId, slots }: { householdId: string; slots: MealSlots }) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<MealSlots>(slots);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function toggle(meal: Meal, weekday: number) {
        setDraft((prev) => {
            const has = prev[meal].includes(weekday);
            const next = has ? prev[meal].filter((d) => d !== weekday) : [...prev[meal], weekday].sort((a, b) => a - b);
            return { ...prev, [meal]: next };
        });
    }

    async function handleSave() {
        setBusy(true);
        setError(null);
        try {
            await saveMealSlots(householdId, draft);
            await refreshMeals(householdId);
            setOpen(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Dialog.Root
            open={open}
            onOpenChange={(next) => {
                setOpen(next);
                if (next) setDraft(slots);
            }}
        >
            <Dialog.Trigger asChild>
                <Button variant="secondary">Meals to plan</Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog">
                    <Dialog.Title className="dialog__title">Meals to plan</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Which meals get a place on which days, for everyone. Any day can still have an extra meal added.
                    </Dialog.Description>
                    <Stack gap="md">
                        <div className="meals-slots-table" role="group" aria-label="Meals by weekday">
                            <table>
                                <thead>
                                    <tr>
                                        <th scope="col">
                                            <span className="sr-only">Meal</span>
                                        </th>
                                        {WEEKDAY_NAMES.map((name) => (
                                            <th key={name} scope="col">
                                                <abbr title={name}>{name.slice(0, 3)}</abbr>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {MEALS.map((meal) => (
                                        <tr key={meal}>
                                            <th scope="row">{MEAL_LABELS[meal]}</th>
                                            {WEEKDAY_NAMES.map((name, weekday) => (
                                                <td key={name}>
                                                    <input
                                                        type="checkbox"
                                                        aria-label={`${MEAL_LABELS[meal]} on ${name}`}
                                                        checked={draft[meal].includes(weekday)}
                                                        onChange={() => toggle(meal, weekday)}
                                                    />
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {error && <Alert tone="error">{error}</Alert>}
                        <div className="dialog__actions">
                            <Dialog.Close asChild>
                                <Button variant="secondary">Cancel</Button>
                            </Dialog.Close>
                            <Button loading={busy} onClick={() => void handleSave()}>
                                Save
                            </Button>
                        </div>
                    </Stack>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
