import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Spinner, Tabs, type TabItem } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import {
    describeAmount,
    emptyValues,
    formatValue,
    MEALS,
    MEAL_LABELS,
    recipePerServing,
    scalePer100,
    scaleServings,
    type MealKey,
    type Values,
} from './foodMath';
import {
    addFavorite,
    fetchUsdaFood,
    logFood,
    useCustomFoods,
    useCustomRecipes,
    useFavorites,
    useFoodSearch,
    useRecentFoods,
    type CustomFood,
    type CustomRecipe,
    type LoggedEntry,
} from './foodApi';
import { plannedSource, type PlannedChoice } from './plannedFood';
import { usePlannedChoices } from './plannedFoodApi';
import type { FoodDetail, FoodSearchRow } from '../../../../supabase/functions/_shared/fdcFood.ts';

type Step = 'search' | 'serve' | 'manual';
type Source = 'plan' | 'search' | 'mine' | 'favorites' | 'recent';

const TABS: TabItem<Source>[] = [
    { key: 'search', label: 'Search' },
    { key: 'mine', label: 'My foods' },
    { key: 'favorites', label: 'Favourites' },
    { key: 'recent', label: 'Recent' },
];

type Pick =
    | { kind: 'usda'; row: FoodSearchRow; detail: FoodDetail }
    | { kind: 'custom'; food: CustomFood }
    | { kind: 'recipe'; recipe: CustomRecipe; perServing: Values }
    | { kind: 'planned'; choice: PlannedChoice }
    | { kind: 'recent'; entry: LoggedEntry };

function kcalOf(values: Values): string {
    return values.kcal === null ? 'calories not counted' : `${Math.round(values.kcal).toLocaleString('en-US')} kcal`;
}

/** A recipe's own serving, whichever list it is shown in. */
function recipeValues(recipe: CustomRecipe): Values {
    return recipePerServing(recipe.ingredients, recipe.servings);
}

interface LogFoodDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The household whose meal plan is offered, and whose recipes are read. */
    householdId: string;
    /** The day this goes on, as YYYY-MM-DD. */
    day: string;
    /** Which meal it opens on. */
    meal?: MealKey;
    /**
     * A meal_plan row to open on straight away, so the Kitchen's meals card can
     * log what was planned without the person finding it again (Dec 10, 2026).
     */
    initialPlannedId?: string;
    /** "Log dinner" — the dialog's own title. */
    title?: string;
}

/**
 * Logging a food (health_nutrition_journal_phase79).
 *
 * One dialog, two steps: find the food (USDA through the health-food function,
 * a food of your own, a favourite or something logged before), then say how
 * much. Typing a food in by hand is always one tap away, since USDA doesn't
 * know everything and the paid readers are off until the app earns money.
 *
 * Nothing here shows a target or a calorie budget: the journal records what
 * was eaten. Targets live in their own dialog, behind the person's choice.
 */
export function LogFoodDialog({ open, onOpenChange, householdId, day, meal = 'breakfast', initialPlannedId, title }: LogFoodDialogProps) {
    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close food-log-dialog">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">{title ?? 'Log food'}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        What you ate on the plan, one of your own foods, a search of USDA, or a food typed in by hand. A record of what you ate, not a budget.
                    </Dialog.Description>
                    {open && (
                        <LogFoodForm
                            householdId={householdId}
                            day={day}
                            meal={meal}
                            initialPlannedId={initialPlannedId}
                            onDone={() => onOpenChange(false)}
                            onCancel={() => onOpenChange(false)}
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function LogFoodForm({
    householdId,
    day,
    meal,
    initialPlannedId,
    onDone,
    onCancel,
}: {
    householdId: string;
    day: string;
    meal: MealKey;
    initialPlannedId?: string;
    onDone: () => void;
    onCancel: () => void;
}) {
    const [step, setStep] = useState<Step>('search');
    // Opening on one planned meal (from the Kitchen's meals card): Back returns
    // to the tabs rather than reopening it.
    const [openedOnPlan, setOpenedOnPlan] = useState(false);
    const [source, setSource] = useState<Source>('search');
    const [query, setQuery] = useState('');
    const [picked, setPicked] = useState<Pick | null>(null);
    const [opening, setOpening] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const search = useFoodSearch(query);
    const { foods } = useCustomFoods();
    const { favorites } = useFavorites();
    const { recent } = useRecentFoods();
    const { recipes } = useCustomRecipes();
    // What the household is cooking that day, so a planned meal is one tap away
    const planned = usePlannedChoices(householdId, day);
    const tabs: TabItem<Source>[] = planned.choices.length > 0 ? [{ key: 'plan', label: 'Planned' }, ...TABS] : TABS;
    const planChoice =
        !picked && !openedOnPlan && initialPlannedId
            ? planned.choices.find((choice) => choice.id === initialPlannedId) ?? null
            : null;
    const shownPick: Pick | null = picked ?? (planChoice ? { kind: 'planned', choice: planChoice } : null);
    const shownStep: Step = planChoice ? 'serve' : step;

    async function pickUsda(row: FoodSearchRow) {
        setOpening(true);
        setError(null);
        try {
            const detail = await fetchUsdaFood(row.fdcId);
            setPicked({ kind: 'usda', row, detail });
            setStep('serve');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setOpening(false);
        }
    }

    function backToSearch() {
        setPicked(null);
        setStep('search');
        setError(null);
    }

    return (
        <>
            {error && <Alert tone="error">{error}</Alert>}

            {shownStep === 'search' && (
                <>
                    <Tabs label="Where to look" items={tabs} value={source} onChange={setSource}>
                        {source === 'plan' && (
                            <div>
                                <p className="muted">
                                    Planned for this day in the Kitchen. Logging one records a serving of it.
                                </p>
                                {planned.choices.length === 0 && <p className="muted">Nothing planned for this day.</p>}
                                <ul className="food-results list-reset">
                                    {planned.choices.map((choice) => (
                                        <li key={choice.id}>
                                            <button
                                                type="button"
                                                className="food-result"
                                                onClick={() => {
                                                    setPicked({ kind: 'planned', choice });
                                                    setStep('serve');
                                                }}
                                            >
                                                <span className="food-result__name">{choice.title}</span>
                                                <span className="food-result__meta muted">
                                                    {MEAL_LABELS[choice.meal]} · {choice.values ? `${kcalOf(choice.values)} a serving` : 'not counted'}
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {source === 'search' && (
                            <div className="food-search">
                                <FormField label="Search USDA" htmlFor="foodQuery" hint="Two letters or more. FoodData Central is free and public domain.">
                                    <Input
                                        id="foodQuery"
                                        type="search"
                                        value={query}
                                        onChange={(event) => setQuery(event.target.value)}
                                        placeholder="Oatmeal, milk, banana…"
                                        autoComplete="off"
                                    />
                                </FormField>
                                {opening && <Spinner />}
                                {query.trim().length >= 2 && search.loading && <p className="muted">Looking…</p>}
                                {search.error && <Alert tone="error">{search.error}</Alert>}
                                {query.trim().length >= 2 && !search.loading && !search.error && search.results.length === 0 && (
                                    <p className="muted">Nothing found. Add it by hand?</p>
                                )}
                                {search.results.length > 0 && (
                                    <ul className="food-results list-reset">
                                        {search.results.map((row) => (
                                            <li key={row.fdcId}>
                                                <button type="button" className="food-result" onClick={() => void pickUsda(row)}>
                                                    <span className="food-result__name">{row.description}</span>
                                                    <span className="food-result__meta muted">
                                                        {row.brand ? `${row.brand} · ` : ''}
                                                        {kcalOf(row.per100)} per 100 g
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                <p className="muted food-credit">
                                    Food data from USDA FoodData Central. Values are per 100 g; you say how much you ate next.
                                </p>
                            </div>
                        )}

                        {source === 'mine' && (
                            <div>
                                {foods.length === 0 ? (
                                    <p className="muted">
                                        No foods of your own yet. Use “Add a food of my own” below, and it will be here next time.
                                    </p>
                                ) : (
                                    <ul className="food-results list-reset">
                                        {foods.map((food) => (
                                            <li key={food.id}>
                                                <button
                                                    type="button"
                                                    className="food-result"
                                                    onClick={() => {
                                                        setPicked({ kind: 'custom', food });
                                                        setStep('serve');
                                                    }}
                                                >
                                                    <span className="food-result__name">{food.name}</span>
                                                    <span className="food-result__meta muted">
                                                        {food.brand ? `${food.brand} · ` : ''}1 {food.servingUnit}: {kcalOf(food.values)}
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                {recipes.length > 0 && (
                                    <>
                                        <h3 className="food-subhead">My recipes</h3>
                                        <ul className="food-results list-reset">
                                            {recipes.map((recipe) => (
                                                <li key={recipe.id}>
                                                    <button
                                                        type="button"
                                                        className="food-result"
                                                        onClick={() => {
                                                            setPicked({
                                                                kind: 'recipe',
                                                                recipe,
                                                                perServing: recipeValues(recipe),
                                                            });
                                                            setStep('serve');
                                                        }}
                                                    >
                                                        <span className="food-result__name">{recipe.name}</span>
                                                        <span className="food-result__meta muted">
                                                            {recipe.servings} serving{recipe.servings === 1 ? '' : 's'} ·{' '}
                                                            {kcalOf(recipeValues(recipe))} a serving
                                                        </span>
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    </>
                                )}
                            </div>
                        )}

                        {source === 'favorites' && (
                            <div>
                                {favorites.length === 0 ? (
                                    <p className="muted">Nothing saved yet. Tick “Keep in favourites” when you log something you eat often.</p>
                                ) : (
                                    <ul className="food-results list-reset">
                                        {favorites.map((favorite) => {
                                            const custom = foods.find((food) => food.id === favorite.customFoodId);
                                            const recipe = recipes.find((item) => item.id === favorite.customRecipeId);
                                            return (
                                                <li key={favorite.id}>
                                                    <button
                                                        type="button"
                                                        className="food-result"
                                                        onClick={() => {
                                                            if (custom) {
                                                                setPicked({ kind: 'custom', food: custom });
                                                                setStep('serve');
                                                            } else if (recipe) {
                                                                setPicked({ kind: 'recipe', recipe, perServing: recipeValues(recipe) });
                                                                setStep('serve');
                                                            } else if (favorite.fdcId) {
                                                                void pickUsda({
                                                                    fdcId: favorite.fdcId,
                                                                    description: favorite.name,
                                                                    brand: null,
                                                                    dataType: null,
                                                                    per100: emptyValues(),
                                                                });
                                                            }
                                                        }}
                                                    >
                                                        <span className="food-result__name">{favorite.name}</span>
                                                        <span className="food-result__meta muted">
                                                            {describeAmount(favorite.defaultAmount, favorite.defaultUnit)}
                                                        </span>
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>
                        )}

                        {source === 'recent' && (
                            <div>
                                {recent.length === 0 ? (
                                    <p className="muted">Nothing logged yet. Once you log a few things they'll be here.</p>
                                ) : (
                                    <ul className="food-results list-reset">
                                        {recent.map((entry) => (
                                            <li key={entry.id}>
                                                <button
                                                    type="button"
                                                    className="food-result"
                                                    onClick={() => {
                                                        setPicked({ kind: 'recent', entry });
                                                        setStep('serve');
                                                    }}
                                                >
                                                    <span className="food-result__name">{entry.description}</span>
                                                    <span className="food-result__meta muted">
                                                        {describeAmount(entry.amount, entry.unit)} · {kcalOf(entry.values)}
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        )}
                    </Tabs>

                    <div className="dialog__actions food-log-dialog__foot">
                        <Button variant="ghost" onClick={() => setStep('manual')}>
                            Add a food of my own
                        </Button>
                        <Button variant="ghost" onClick={onCancel}>
                            Cancel
                        </Button>
                    </div>
                </>
            )}

            {shownStep === 'serve' && shownPick && (
                <ServeStep
                    picked={shownPick}
                    day={day}
                    meal={meal}
                    onBack={() => {
                        setOpenedOnPlan(true);
                        backToSearch();
                    }}
                    onDone={onDone}
                    onError={setError}
                />
            )}

            {step === 'manual' && <ManualStep day={day} meal={meal} onBack={() => setStep('search')} onDone={onDone} />}
        </>
    );
}

function ServeStep({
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
                <select id="foodMeal" className="input" value={mealKey} onChange={(event) => setMealKey(event.target.value as MealKey)}>
                    {MEALS.map((key) => (
                        <option key={key} value={key}>
                            {MEAL_LABELS[key]}
                        </option>
                    ))}
                </select>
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

function ManualStep({
    day,
    meal,
    onBack,
    onDone,
}: {
    day: string;
    meal: MealKey;
    onBack: () => void;
    onDone: () => void;
}) {
    const [description, setDescription] = useState('');
    const [mealKey, setMealKey] = useState<MealKey>(meal);
    const [amount, setAmount] = useState('1');
    const [unit, setUnit] = useState('serving');
    const [kcal, setKcal] = useState('');
    const [protein, setProtein] = useState('');
    const [carbs, setCarbs] = useState('');
    const [fat, setFat] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function number(value: string): number | null {
        const n = Number(value);
        return value.trim() && Number.isFinite(n) && n >= 0 ? n : null;
    }

    async function save() {
        if (!description.trim()) return setError('What did you eat?');
        const amountNumber = Number(amount);
        if (!(amountNumber > 0)) return setError('How much?');
        setBusy(true);
        setError(null);
        try {
            await logFood({
                day,
                meal: mealKey,
                source: 'manual',
                description,
                amount: amountNumber,
                unit,
                values: {
                    ...emptyValues(),
                    kcal: number(kcal),
                    protein: number(protein),
                    carbs: number(carbs),
                    fat: number(fat),
                },
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <>
            {error && <Alert tone="error">{error}</Alert>}
            <FormField label="What did you eat?" htmlFor="manualName">
                <Input id="manualName" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={300} />
            </FormField>
            <div className="food-manual-grid">
                <FormField label="How much" htmlFor="manualAmount">
                    <Input id="manualAmount" type="number" min="0.1" step="0.1" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </FormField>
                <FormField label="Unit" htmlFor="manualUnit" hint="cup, slice, serving…">
                    <Input id="manualUnit" value={unit} onChange={(event) => setUnit(event.target.value)} maxLength={40} />
                </FormField>
                <FormField label="Which meal" htmlFor="manualMeal">
                    <select id="manualMeal" className="input" value={mealKey} onChange={(event) => setMealKey(event.target.value as MealKey)}>
                        {MEALS.map((key) => (
                            <option key={key} value={key}>
                                {MEAL_LABELS[key]}
                            </option>
                        ))}
                    </select>
                </FormField>
            </div>
            <div className="food-manual-grid">
                <FormField label="Calories" htmlFor="manualKcal" hint="Leave blank if you don't know">
                    <Input id="manualKcal" type="number" min="0" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} />
                </FormField>
                <FormField label="Protein (g)" htmlFor="manualProtein">
                    <Input id="manualProtein" type="number" min="0" inputMode="decimal" value={protein} onChange={(e) => setProtein(e.target.value)} />
                </FormField>
                <FormField label="Carbs (g)" htmlFor="manualCarbs">
                    <Input id="manualCarbs" type="number" min="0" inputMode="decimal" value={carbs} onChange={(e) => setCarbs(e.target.value)} />
                </FormField>
                <FormField label="Fat (g)" htmlFor="manualFat">
                    <Input id="manualFat" type="number" min="0" inputMode="decimal" value={fat} onChange={(e) => setFat(e.target.value)} />
                </FormField>
            </div>
            <div className="dialog__actions">
                <Button variant="ghost" onClick={onBack}>
                    Back
                </Button>
                <Button loading={busy} onClick={() => void save()}>
                    Add it
                </Button>
            </div>
        </>
    );
}
