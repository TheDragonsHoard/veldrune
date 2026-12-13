import * as Dialog from '@radix-ui/react-dialog';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '../../components/icons';
import { Alert, Button, Caps, Card, DialogCloseButton, FormField, IconButton, Select, Spinner, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import type { Store } from '../shopping/shoppingApi';
import { useShopping } from '../shopping/useShopping';
import {
    addDays,
    formatDay,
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
import { MealDialog } from './MealDialog';
import { useIngredientsOf, useProfiles, type MemberProfile } from '../health/healthApi';
import { MealFit } from '../health/MealFit';
import type { RecipeIngredient } from '../kitchen/kitchenApi';
import { deleteMeal, refreshMeals, saveMealSlots, shopForRecipes, useMeals, useMealSlots } from './mealsApi';
import { useNutritionData, useRecipeServings } from '../nutrition/nutritionApi';
import { formatAmount, percentDV, type Nutrition } from '../nutrition/nutritionMath';
import { planNutrition, type PlanNutrition } from '../nutrition/planNutrition';
import { SuggestMealDialog, SuggestWeekDialog } from '../suggest/SuggestDialogs';
import { storeChoices } from '../shopping/stores/storeMath';

/** The meal plan, as the Kitchen tab's Suggested meals section. */
export function MealsPanel({ householdId }: { householdId: string }) {
    return <MealsBoard householdId={householdId} />;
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

    const { meals, loading, error } = useMeals(householdId, start, end);
    const slots = useMealSlots(householdId);
    const { stores } = useShopping(householdId);
    const [actionError, setActionError] = useState<string | null>(null);
    // Flags for planned recipes that don't suit someone (diet_health_phase41)
    const { profiles } = useProfiles(householdId);
    const anyNeeds = profiles.some((p) => p.diets.length || p.allergies.length || p.avoid.length || p.conditions.length);
    const recipeIds = meals.flatMap((m) => (m.recipe_id ? [m.recipe_id] : []));
    // Ingredients also give each day's nutrition (nutrition_phase43)
    const ingredients = useIngredientsOf(recipeIds, true);
    const servings = useRecipeServings(recipeIds);
    const nutritionData = useNutritionData(householdId);
    const plan = useMemo(
        () => (nutritionData && servings && ingredients.size ? planNutrition(meals, ingredients, servings, nutritionData) : null),
        [meals, ingredients, servings, nutritionData],
    );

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
    // Suggestions (suggest/): vary the week, and fill what's still empty from today on
    const recent = useMemo(() => new Set(meals.flatMap((m) => (m.recipe_id ? [m.recipe_id] : []))), [meals]);
    const emptySlots = useMemo(
        () => days.filter((d) => d >= today).flatMap((d) => mealsForDay(d, slots, meals).filter((m) => plannedFor(meals, d, m).length === 0).map((meal) => ({ day: d, meal }))),
        [days, today, slots, meals],
    );

    return (
        <Stack gap="lg">
            <Card elevated>
                <Stack gap="md">
                    <header className="page-heading">
                        <h2 id="meals-title">Meal plan</h2>
                        <p className="muted">Plan the week together. Recipes from the book can go straight onto the shopping list.</p>
                        {plan?.average && (
                            <p className="meals-week-nutrition">
                                Planned days average {summaryOf(plan.average)}, a serving of each recipe.
                            </p>
                        )}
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
                            <SuggestWeekDialog householdId={householdId} slots={emptySlots} recent={recent} />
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
                            profiles={anyNeeds ? profiles : []}
                            ingredients={ingredients}
                            plan={plan}
                            recent={recent}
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
    /** Everyone's needs, empty when nobody has any recorded. */
    profiles: MemberProfile[];
    ingredients: Map<string, RecipeIngredient[]>;
    /** Nutrition for the week's planned recipes, once loaded. */
    plan: PlanNutrition | null;
    /** Book recipes planned this week, for suggestions. */
    recent: Set<string>;
    onRemove: (item: PlannedMeal) => void;
}

/** "about 1,850 calories (93% of a day), 62 g protein, 2,100 mg sodium" */
function summaryOf(n: Nutrition): string {
    return `about ${formatAmount('kcal', n.kcal)} calories (${percentDV('kcal', n.kcal)}% of a day), ${formatAmount('protein', n.protein)} protein, ${formatAmount('sodium', n.sodium)} sodium`;
}

function DayCard({ householdId, day, isToday, slots, meals, profiles, ingredients, plan, recent, onRemove }: DayCardProps) {
    const shown = mealsForDay(day, slots, meals);
    const extra = otherMeals(shown);
    const totals = plan?.byDay.get(day);

    return (
        <li className={cn('meals-day', isToday && 'meals-day--today')}>
            <h3 className="meals-day__title">
                {formatDay(day)}
                {isToday && (
                    <Caps as="span" className="pill">
                        Today
                    </Caps>
                )}
            </h3>
            {totals && totals.counted > 0 && (
                <p className="meals-day__nutrition">
                    {summaryOf(totals.total).replace(/^a/, 'A')}
                    {totals.uncounted > 0 && `; ${totals.uncounted} meal${totals.uncounted === 1 ? '' : 's'} not counted`}
                </p>
            )}

            {shown.length === 0 && <p className="muted meals-day__empty">No meals planned on {WEEKDAY_NAMES[new Date(`${day}T00:00:00`).getDay()]}s.</p>}

            {shown.map((meal) => {
                const items = plannedFor(meals, day, meal);
                return (
                    <section key={meal} className="meals-slot" aria-label={`${MEAL_LABELS[meal]}, ${formatDay(day)}`}>
                        <div className="meals-slot__head">
                            <Caps as="h4" className="meals-slot__label">{MEAL_LABELS[meal]}</Caps>
                            <span className="meals-slot__buttons">
                                {items.length === 0 && <SuggestMealDialog householdId={householdId} day={day} meal={meal} recent={recent} />}
                                <MealDialog householdId={householdId} day={day} meal={meal} />
                            </span>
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
                                            {item.recipe_id && profiles.length > 0 && ingredients.has(item.recipe_id) && (
                                                <MealFit
                                                    householdId={householdId}
                                                    recipeId={item.recipe_id}
                                                    ingredients={ingredients.get(item.recipe_id)!}
                                                    profiles={profiles}
                                                    perServing={plan?.perRecipe.get(item.recipe_id)}
                                                />
                                            )}
                                        </span>
                                        <span className="meals-item__actions">
                                            <MealDialog householdId={householdId} day={day} meal={meal} item={item} />
                                            <IconButton label={`Remove ${item.title}`} icon={<CloseIcon />} size="sm" onClick={() => onRemove(item)} />
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                );
            })}

            {extra.length > 0 && <MealDialog householdId={householdId} day={day} meal={extra[0]} choices={extra} />}
        </li>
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
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Shop for this week</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Adds what {recipeIds.length === 1 ? 'the planned recipe needs' : `the ${recipeIds.length} planned recipes need`} from today on,
                        skipping what's in the pantry or already on the list. Notes like takeout aren't shopped for.
                    </Dialog.Description>
                    <Stack gap="md">
                        {!result && (
                            <FormField label="Store" htmlFor="mealStore" hint="Optional">
                                <Select id="mealStore" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                                    <option value="">Any store</option>
                                    {storeChoices(stores, storeId).map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.name}
                                        </option>
                                    ))}
                                </Select>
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
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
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
