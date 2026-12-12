import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Stack } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { emptyValues, formatValue, recipePerServing, type Values } from './foodMath';
import { per100FromServing } from './foodMath';
import { saveCustomRecipe, useCustomFoods, type CustomRecipe, type RecipeIngredient } from './foodApi';

interface Draft {
    key: string;
    name: string;
    grams: string;
    kcal: string;
    protein: string;
    carbs: string;
    fat: string;
}

function emptyDraft(): Draft {
    return { key: crypto.randomUUID(), name: '', grams: '100', kcal: '', protein: '', carbs: '', fat: '' };
}

function draftToIngredient(draft: Draft): RecipeIngredient {
    return {
        name: draft.name.trim(),
        grams: Number(draft.grams) || 0,
        per100: {
            ...emptyValues(),
            kcal: draft.kcal.trim() ? Number(draft.kcal) : null,
            protein: draft.protein.trim() ? Number(draft.protein) : null,
            carbs: draft.carbs.trim() ? Number(draft.carbs) : null,
            fat: draft.fat.trim() ? Number(draft.fat) : null,
        },
    };
}

function ingredientToDraft(ingredient: RecipeIngredient): Draft {
    return {
        key: crypto.randomUUID(),
        name: ingredient.name,
        grams: String(ingredient.grams),
        kcal: ingredient.per100.kcal === null ? '' : String(ingredient.per100.kcal),
        protein: ingredient.per100.protein === null ? '' : String(ingredient.per100.protein),
        carbs: ingredient.per100.carbs === null ? '' : String(ingredient.per100.carbs),
        fat: ingredient.per100.fat === null ? '' : String(ingredient.per100.fat),
    };
}

/**
 * A recipe of your own, for the journal (health_nutrition_journal_phase79).
 *
 * Nutrition is worked out from the ingredients, so a bowl of something you cook
 * every week is logged in one tap. Each line is per 100 g of that ingredient,
 * which is how the packet and USDA both give it; the totals divide by the
 * servings. Ingredients are typed or taken from a food of your own.
 *
 * This is not the household's recipe book: nothing here is shared, and nothing
 * from the book is copied. Only the person sees it.
 */
export function CustomRecipeDialog({ item, trigger }: { item?: CustomRecipe; trigger: React.ReactNode }) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close food-custom-dialog">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">{item ? `Edit ${item.name}` : 'A recipe of my own'}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Its nutrition is added up from the ingredients and divided by the servings. Only you see this.
                    </Dialog.Description>
                    {open && <CustomRecipeForm item={item} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function CustomRecipeForm({ item, onDone }: { item?: CustomRecipe; onDone: () => void }) {
    const { foods } = useCustomFoods();
    const [name, setName] = useState(item?.name ?? '');
    const [nameError, setNameError] = useState<string | null>(null);
    const [servings, setServings] = useState(String(item?.servings ?? 1));
    const [servingsError, setServingsError] = useState<string | null>(null);
    const [notes, setNotes] = useState(item?.notes ?? '');
    const [drafts, setDrafts] = useState<Draft[]>(() => (item?.ingredients ?? []).map(ingredientToDraft));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const ingredients = drafts.filter((draft) => draft.name.trim() && Number(draft.grams) > 0).map(draftToIngredient);
    const servingCount = Number(servings);
    const perServing: Values = recipePerServing(ingredients, servingCount > 0 ? servingCount : 0);

    function update(key: string, patch: Partial<Draft>) {
        setDrafts((current) => current.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)));
    }

    /** Filling a line from a food of your own saves typing, and its grams. */
    function fillFromFood(key: string, foodName: string) {
        const food = foods.find((candidate) => candidate.name.toLowerCase() === foodName.trim().toLowerCase());
        if (!food) return;
        const per100 = per100FromServing(food.values, food.gramsPerServing);
        update(key, {
            name: food.name,
            grams: food.gramsPerServing ? String(food.gramsPerServing) : '100',
            kcal: per100.kcal === null ? '' : String(per100.kcal),
            protein: per100.protein === null ? '' : String(per100.protein),
            carbs: per100.carbs === null ? '' : String(per100.carbs),
            fat: per100.fat === null ? '' : String(per100.fat),
        });
    }

    async function save() {
        if (!name.trim()) return setNameError('What is the recipe called?');
        if (!(servingCount > 0)) return setServingsError('How many servings does it make?');
        setNameError(null);
        setServingsError(null);
        if (ingredients.length === 0) return setError('Add at least one ingredient, with its grams.');
        setBusy(true);
        setError(null);
        try {
            await saveCustomRecipe({
                id: item?.id,
                name,
                servings: servingCount,
                notes,
                ingredients,
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                void save();
            }}
        >
            <Stack gap="md">
                <div className="food-manual-grid">
                    <FormField label="Name" htmlFor="crName" error={nameError ?? undefined}>
                        <Input
                            id="crName"
                            value={name}
                            onChange={(event) => {
                                setName(event.target.value);
                                setNameError(null);
                            }}
                            maxLength={200}
                            required
                        />
                    </FormField>
                    <FormField label="Servings it makes" htmlFor="crServings" error={servingsError ?? undefined}>
                        <Input
                            id="crServings"
                            type="number"
                            min="1"
                            step="1"
                            inputMode="numeric"
                            value={servings}
                            onChange={(event) => {
                                setServings(event.target.value);
                                setServingsError(null);
                            }}
                        />
                    </FormField>
                </div>

                <datalist id="crFoodNames">
                    {foods.map((food) => (
                        <option key={food.id} value={food.name} />
                    ))}
                </datalist>

                <fieldset className="food-fieldset">
                    <legend>Ingredients</legend>
                    {drafts.length === 0 && <p className="muted">No ingredients yet. Add one line for each thing that goes in.</p>}
                    {drafts.map((draft, index) => (
                        <div key={draft.key} className="food-ingredient">
                            <FormField label={`Ingredient ${index + 1}`} htmlFor={`ci-name-${draft.key}`}>
                                <Input
                                    id={`ci-name-${draft.key}`}
                                    list="crFoodNames"
                                    value={draft.name}
                                    onChange={(event) => {
                                        update(draft.key, { name: event.target.value });
                                        fillFromFood(draft.key, event.target.value);
                                    }}
                                    placeholder="Flour"
                                    maxLength={200}
                                />
                            </FormField>
                            <div className="food-ingredient__figures">
                                <FormField label="Grams" htmlFor={`ci-g-${draft.key}`}>
                                    <Input
                                        id={`ci-g-${draft.key}`}
                                        type="number"
                                        min="1"
                                        step="any"
                                        inputMode="decimal"
                                        value={draft.grams}
                                        onChange={(event) => update(draft.key, { grams: event.target.value })}
                                    />
                                </FormField>
                                <FormField label="kcal / 100 g" htmlFor={`ci-k-${draft.key}`}>
                                    <Input
                                        id={`ci-k-${draft.key}`}
                                        type="number"
                                        min="0"
                                        step="any"
                                        inputMode="decimal"
                                        value={draft.kcal}
                                        onChange={(event) => update(draft.key, { kcal: event.target.value })}
                                    />
                                </FormField>
                                <FormField label="Protein" htmlFor={`ci-p-${draft.key}`}>
                                    <Input
                                        id={`ci-p-${draft.key}`}
                                        type="number"
                                        min="0"
                                        step="any"
                                        inputMode="decimal"
                                        value={draft.protein}
                                        onChange={(event) => update(draft.key, { protein: event.target.value })}
                                    />
                                </FormField>
                                <FormField label="Carbs" htmlFor={`ci-c-${draft.key}`}>
                                    <Input
                                        id={`ci-c-${draft.key}`}
                                        type="number"
                                        min="0"
                                        step="any"
                                        inputMode="decimal"
                                        value={draft.carbs}
                                        onChange={(event) => update(draft.key, { carbs: event.target.value })}
                                    />
                                </FormField>
                                <FormField label="Fat" htmlFor={`ci-f-${draft.key}`}>
                                    <Input
                                        id={`ci-f-${draft.key}`}
                                        type="number"
                                        min="0"
                                        step="any"
                                        inputMode="decimal"
                                        value={draft.fat}
                                        onChange={(event) => update(draft.key, { fat: event.target.value })}
                                    />
                                </FormField>
                            </div>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setDrafts((current) => current.filter((item) => item.key !== draft.key))}
                            >
                                Remove ingredient
                            </Button>
                        </div>
                    ))}
                    <Button variant="secondary" size="sm" onClick={() => setDrafts((current) => [...current, emptyDraft()])}>
                        Add an ingredient
                    </Button>
                </fieldset>

                <FormField label="Notes" htmlFor="crNotes" hint="Optional: how it's cooked, what it goes with">
                    <Input id="crNotes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} />
                </FormField>

                <p className="food-preview" role="status">
                    A serving: {formatValue('kcal', perServing.kcal)} · {formatValue('protein', perServing.protein)} protein ·{' '}
                    {formatValue('carbs', perServing.carbs)} carbs · {formatValue('fat', perServing.fat)} fat
                </p>

                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        {item ? 'Save' : 'Save this recipe'}
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
