import { useState } from 'react';
import { ExternalLinkIcon } from '../../components/icons';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Spinner, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { HouseholdShell } from '../households/HouseholdShell';
import { useAccess } from '../members';
import { DIET_LABELS, formatMinutes } from './categories';
import {
    addRecipeToShopping,
    deleteRecipe,
    saveRecipe,
    setRecipeStatus,
    totalMinutes,
    updateRecipe,
    type NewRecipe,
    type ShoppingAddResult,
} from './kitchenApi';
import { CookDialog } from './CookDialog';
import type { PantryItem } from './kitchenApi';
import { LowAfterCooking } from './LowAfterCooking';
import { MadeItGallery } from './MadeItGallery';
import { RecipeDiscussion } from './RecipeDiscussion';
import { RecipeForm } from './RecipeForm';
import { applyPhotoChange, type PhotoChange } from './recipePhotosApi';
import { courseLabelOf, cuisineLabelOf, monogramOf, stepsOf } from './recipeUtils';
import { formatAmount } from './cookingApi';
import { usePantryStock, type IngredientStock } from './usePantryStock';
import { useRecipes } from './useRecipes';
import { useProfiles } from '../health/healthApi';
import { SaveVersionDialog } from '../health/SaveVersionDialog';
import { SwapDialog } from '../health/SwapDialog';
import { TailorPanel } from '../health/TailorPanel';
import { ingredientFlags, problemsFor } from '../health/tailor';
import { worst } from '../health/rules';
import { applySwaps, swapQuantity, swapSteps, type SwapOption } from '../health/swaps';
import { useEating } from '../health/useEating';
import { ShareDialog } from '../messages/ShareDialog';
import { NutritionPanel } from '../nutrition/NutritionPanel';
import { useNutritionData } from '../nutrition/nutritionApi';
import { recipeNutrition } from '../nutrition/nutritionMath';

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

type Mode = 'read' | 'edit' | 'variation';

export function RecipeReaderPage() {
    const { recipeId = '' } = useParams<{ recipeId: string }>();
    return (
        <HouseholdShell>
            {/* Keyed by recipe, so ticks and edit mode start fresh on each recipe */}
            {(household) => <Reader key={recipeId} householdId={household.id} recipeId={recipeId} />}
        </HouseholdShell>
    );
}

function summarizeShopping(title: string, result: ShoppingAddResult): string {
    const total = result.added + result.inPantry + result.alreadyListed;
    if (total === 0) return `${title} has no ingredients to add.`;
    if (result.added === 0) return `You have everything for ${title}.`;

    const parts: string[] = [`${result.added} added to the shopping list`];
    if (result.partlyStocked) {
        parts.push(
            result.partlyStocked === 1
                ? '1 of them only for what the pantry is short'
                : `${result.partlyStocked} of them only for what the pantry is short`,
        );
    }
    if (result.inPantry) parts.push(`${result.inPantry} already in the pantry`);
    if (result.alreadyListed) parts.push(`${result.alreadyListed} already on the list`);
    return `${title}: ${parts.join(', ')}.`;
}

/** The tag beside an ingredient: what the pantry has of it. */
function stockTag(stock: IngredientStock | undefined): { text: string; tone: string } | null {
    if (!stock) return null;
    switch (stock.status) {
        case 'enough':
        case 'have':
            return { text: 'In the pantry', tone: 'ok' };
        case 'short': {
            const unit = stock.have_unit ? ` ${stock.have_unit}` : '';
            return { text: `Only ${formatAmount(stock.have_amount ?? 0)}${unit} in the pantry`, tone: 'short' };
        }
        case 'out':
            return { text: 'Out', tone: 'out' };
        default:
            return { text: 'Not in the pantry', tone: 'none' };
    }
}

/** "5 of 8 in the pantry · 1 short · 2 to buy" */
function stockSummary(stock: Map<number, IngredientStock>): string | null {
    if (stock.size === 0) return null;
    const all = [...stock.values()];
    const onHand = all.filter((s) => s.status === 'enough' || s.status === 'have').length;
    const short = all.filter((s) => s.status === 'short').length;
    const toBuy = all.filter((s) => s.status === 'out' || s.status === 'missing').length;
    const parts = [`${onHand} of ${all.length} in the pantry`];
    if (short) parts.push(`${short} short`);
    if (toBuy) parts.push(`${toBuy} to buy`);
    return parts.join(' · ');
}

function photoErrorText(err: unknown): string {
    return `The recipe saved, but the photo didn't: ${getErrorMessage(err)}`;
}

function Reader({ householdId, recipeId }: { householdId: string; recipeId: string }) {
    const confirm = useConfirm();
    const navigate = useNavigate();
    const access = useAccess(householdId);
    const data = useRecipes(householdId);
    const pantry = usePantryStock(householdId, recipeId);
    const canManage = access.can('manage_content');

    const [mode, setMode] = useState<Mode>('read');
    const [ticked, setTicked] = useState<number[]>([]);
    const [storeId, setStoreId] = useState('');
    const [busy, setBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);
    // Pantry items the last "We made this" left low, offered for the shopping list
    const [lowAfterCook, setLowAfterCook] = useState<PantryItem[]>([]);
    // Swaps previewed on this page (ingredient index → swap) until saved as a version
    const [swaps, setSwaps] = useState<Map<number, SwapOption>>(() => new Map());
    const { profiles } = useProfiles(householdId);
    const who = useEating(profiles);
    const nutritionData = useNutritionData(householdId);

    if (data.loading) {
        return (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }

    if (data.error) {
        return <Alert tone="error">{data.error}</Alert>;
    }

    const recipe = data.recipes.find((r) => r.id === recipeId);
    const bookLink = `/h/${householdId}/kitchen`;

    if (!recipe) {
        return (
            <Stack gap="md">
                <Alert tone="error">That recipe isn't in this household's book.</Alert>
                <Link to={bookLink} className="link">
                    ← Back to the recipe book
                </Link>
            </Stack>
        );
    }

    const ingredients = data.ingredientsByRecipe.get(recipe.id) ?? [];
    const steps = stepsOf(recipe.instructions);
    const photoUrl = data.photoOf(recipe);
    const canEdit = canManage || (recipe.created_by === data.myPersonId && recipe.status === 'to_try');
    const canDelete = recipe.created_by === data.myPersonId || canManage;
    const original = recipe.based_on_id ? data.recipes.find((r) => r.id === recipe.based_on_id) : undefined;
    const variations = data.recipes.filter((r) => r.based_on_id === recipe.id);
    const cuisine = cuisineLabelOf(recipe);
    const addedBy = recipe.created_by ? data.names.get(recipe.created_by) : undefined;

    const base = ingredients.map((i) => ({ name: i.name, quantity: i.quantity ?? '' }));
    const preview = applySwaps(base, swaps);
    const problems = problemsFor(who.eating);
    const anyNeeds = profiles.some((p) => p.diets.length || p.allergies.length || p.avoid.length || p.conditions.length);
    const shownSteps = swaps.size ? [...swapSteps(preview.applied), ...steps] : steps;
    // Nutrition follows the previewed swaps (nutrition_phase43)
    const nutrition = nutritionData ? recipeNutrition(preview.ingredients, recipe.servings, nutritionData.foods, nutritionData.matches) : null;
    const swapStepCount = shownSteps.length - steps.length;

    function chooseSwap(index: number, option: SwapOption | null) {
        setSwaps((prev) => {
            const next = new Map(prev);
            if (option) next.set(index, option);
            else next.delete(index);
            return next;
        });
    }

    /** Saves the previewed swaps as a new recipe linked to this one, then opens it. */
    async function handleSaveVersion(title: string) {
        const r = recipe!;
        const newId = await saveRecipe({
            householdId,
            title,
            status: 'to_try',
            course: r.course,
            servings: r.servings,
            instructions: shownSteps.join('\n'),
            ingredients: preview.ingredients,
            sourceUrl: r.source_url,
            description: r.description,
            cuisine: r.cuisine,
            diets: r.diets,
            prepMinutes: r.prep_minutes,
            cookMinutes: r.cook_minutes,
            basedOnId: r.id,
        });
        await data.refresh();
        setSwaps(new Map());
        navigate(`${bookLink}/${newId}${who.everyone ? '' : `?eating=${who.eating.map((p) => p.personId).join(',')}`}`);
    }

    const versionTitle =
        who.everyone || who.eating.length === 0 ? `${recipe.title} (adapted)` : `${recipe.title} for ${who.eating.map((p) => p.name).join(' and ')}`;

    const times = [
        { label: 'Prep', value: formatMinutes(recipe.prep_minutes) },
        { label: 'Cook', value: formatMinutes(recipe.cook_minutes) },
        { label: 'Total', value: formatMinutes(totalMinutes(recipe)) },
        { label: 'Serves', value: recipe.servings ? String(recipe.servings) : null },
    ].filter((t) => t.value);

    function toggleTick(index: number) {
        setTicked((prev) => (prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]));
    }

    async function handleAddMissing() {
        setBusy('list');
        setNotice(null);
        try {
            const result = await addRecipeToShopping(recipe!.id, storeId || null);
            setNotice({ tone: 'success', text: summarizeShopping(recipe!.title, result) });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    async function handleStatus(next: 'to_try' | 'house') {
        setBusy('status');
        setNotice(null);
        try {
            await setRecipeStatus(recipe!.id, next);
            setNotice({
                tone: 'success',
                text: next === 'house' ? 'Moved to house recipes.' : 'Moved to the to-try list.',
            });
            await data.refresh();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    async function handleUpdate(input: NewRecipe, photo: PhotoChange) {
        await updateRecipe(recipe!.id, input);
        setMode('read');
        try {
            await applyPhotoChange(householdId, recipe!.id, photo);
            setNotice({ tone: 'success', text: `Saved changes to ${input.title}.` });
        } catch (err) {
            setNotice({ tone: 'error', text: photoErrorText(err) });
        }
        await data.refresh();
    }

    /** Saves the edited copy as a new recipe linked to this one, then opens it. */
    async function handleVariation(input: NewRecipe, photo: PhotoChange) {
        const newId = await saveRecipe({ ...input, basedOnId: recipe!.id });
        try {
            await applyPhotoChange(householdId, newId, photo);
        } catch (err) {
            setNotice({ tone: 'error', text: photoErrorText(err) });
        }
        await data.refresh();
        setMode('read');
        navigate(`${bookLink}/${newId}`);
    }

    async function handleDelete() {
        const extra = variations.length
            ? ` Its ${variations.length} variation${variations.length === 1 ? '' : 's'} will stay in the book.`
            : '';
        if (!await confirm(`Delete ${recipe!.title} from the book? Its discussion will be deleted too.${extra}`)) return;
        setBusy('delete');
        try {
            await deleteRecipe(recipe!);
            navigate(bookLink, { replace: true });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
            setBusy(null);
        }
    }

    return (
        <Stack gap="lg">
            <Link to={bookLink} className="link">
                ← Back to the recipe book
            </Link>

            <article className="folio">
                <header className="folio__hero">
                    <div className="folio__image">
                        {photoUrl ? (
                            <img src={photoUrl} alt={recipe.title} />
                        ) : (
                            <span className="folio__monogram" aria-hidden="true">
                                {monogramOf(recipe.title)}
                            </span>
                        )}
                    </div>

                    <div className="folio__titling">
                        <p className="folio__kicker">
                            {courseLabelOf(recipe)}
                            {cuisine && <> · {cuisine}</>}
                            {recipe.status === 'house' && <span className="folio__seal">House recipe</span>}
                        </p>
                        <h2 className="folio__title">{recipe.title}</h2>
                        {recipe.description && <p className="folio__description">{recipe.description}</p>}

                        {times.length > 0 && (
                            <dl className="folio__times">
                                {times.map((t) => (
                                    <div key={t.label}>
                                        <dt>{t.label}</dt>
                                        <dd>{t.value}</dd>
                                    </div>
                                ))}
                            </dl>
                        )}

                        {recipe.diets.length > 0 && (
                            <p className="folio__diets">
                                {recipe.diets.map((d) => (
                                    <span key={d} className="diet-mark">
                                        {DIET_LABELS[d]}
                                    </span>
                                ))}
                            </p>
                        )}

                        <p className="folio__provenance">
                            {addedBy && <span>Added by {addedBy}</span>}
                            {recipe.based_on_id && (
                                <span>
                                    Adapted from{' '}
                                    {original ? (
                                        <Link to={`${bookLink}/${original.id}`} className="link">
                                            {original.title}
                                        </Link>
                                    ) : (
                                        'a recipe no longer in the book'
                                    )}
                                </span>
                            )}
                            {recipe.source_url && (
                                <a className="link" href={recipe.source_url} target="_blank" rel="noopener noreferrer">
                                    Original source <ExternalLinkIcon />
                                </a>
                            )}
                        </p>
                    </div>
                </header>

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
                {lowAfterCook.length > 0 && (
                    <LowAfterCooking
                        householdId={householdId}
                        recipeTitle={recipe.title}
                        items={lowAfterCook}
                        storeId={storeId || null}
                        onDone={(message) => {
                            setLowAfterCook([]);
                            if (message) setNotice({ tone: 'success', text: message });
                        }}
                    />
                )}

                {mode !== 'read' ? (
                    <div className="folio__sheet">
                        <h3 className="section-title">
                            {mode === 'edit' ? 'Edit this recipe' : 'Make your own version'}
                        </h3>
                        <RecipeForm
                            householdId={householdId}
                            defaultStatus="to_try"
                            canHouse={canManage}
                            mode={mode}
                            initial={{ recipe, ingredients, photoUrl }}
                            onSave={mode === 'edit' ? handleUpdate : handleVariation}
                            onCancel={() => setMode('read')}
                        />
                    </div>
                ) : (
                    <>
                        <div className="folio__actions">
                            <Button size="sm" onClick={() => setMode('variation')}>
                                Make a variation
                            </Button>
                            <CookDialog
                                householdId={householdId}
                                recipeId={recipe.id}
                                recipeTitle={recipe.title}
                                onCooked={(result) => {
                                    setNotice({ tone: 'success', text: result.message });
                                    setLowAfterCook(result.low);
                                }}
                            />
                            {canEdit && (
                                <Button variant="secondary" size="sm" onClick={() => setMode('edit')}>
                                    Edit recipe
                                </Button>
                            )}
                            {canManage && recipe.status === 'to_try' && (
                                <Button variant="ghost" size="sm" loading={busy === 'status'} onClick={() => handleStatus('house')}>
                                    Make house recipe
                                </Button>
                            )}
                            {canManage && recipe.status === 'house' && (
                                <Button variant="ghost" size="sm" loading={busy === 'status'} onClick={() => handleStatus('to_try')}>
                                    Move to try list
                                </Button>
                            )}
                            <ShareDialog kind="recipe" id={recipe.id} title={recipe.title} />
                            {canDelete && (
                                <Button variant="ghost" size="sm" loading={busy === 'delete'} onClick={handleDelete}>
                                    Delete
                                </Button>
                            )}
                        </div>

                        {anyNeeds && (
                            <TailorPanel
                                profiles={profiles}
                                eating={who.eating}
                                everyone={who.everyone}
                                onToggle={who.toggle}
                                onEveryone={who.setEveryone}
                                ingredients={preview.ingredients}
                                perServing={nutrition?.servings ? nutrition.perServing : null}
                                hint="Use Swap beside an ingredient to see the recipe without it."
                            />
                        )}

                        <div className="folio__body">
                            <section className="folio__ingredients" aria-label="Ingredients">
                                <div className="folio__section-head">
                                    <h3 className="section-title">Ingredients</h3>
                                    {stockSummary(pantry.stock) && (
                                        <span className="folio__stock-summary">{stockSummary(pantry.stock)}</span>
                                    )}
                                    {ticked.length > 0 && (
                                        <button type="button" className="text-button" onClick={() => setTicked([])}>
                                            Clear ticks
                                        </button>
                                    )}
                                </div>

                                {swaps.size > 0 && (
                                    <div className="swap-preview" role="status">
                                        <span>
                                            Previewing {swaps.size} swap{swaps.size === 1 ? '' : 's'}. Nothing is saved yet.
                                        </span>
                                        <div className="swap-preview__actions">
                                            <SaveVersionDialog count={swaps.size} defaultTitle={versionTitle} onSave={handleSaveVersion} />
                                            <Button size="sm" variant="ghost" onClick={() => setSwaps(new Map())}>
                                                Undo swaps
                                            </Button>
                                        </div>
                                    </div>
                                )}

                                {ingredients.length === 0 ? (
                                    <p className="muted">No ingredients listed.</p>
                                ) : (
                                    <ul className="list-reset folio__ingredient-list">
                                        {ingredients.map((ing, index) => {
                                            const done = ticked.includes(index);
                                            const swap = swaps.get(index);
                                            const name = swap && !swap.omit ? swap.name : ing.name;
                                            const quantity = swap && !swap.omit ? swapQuantity(swap, ing.quantity ?? '') : ing.quantity;
                                            const tag = swap ? null : stockTag(pantry.stock.get(ing.position));
                                            const flags = swap?.omit ? [] : ingredientFlags(who.eating, name);
                                            const level = worst(flags);
                                            return (
                                                <li key={`${ing.name}-${index}`} className={cn('folio__ingredient', done && 'is-ticked', swap?.omit && 'is-omitted')}>
                                                    <label>
                                                        <input type="checkbox" checked={done} onChange={() => toggleTick(index)} />
                                                        <span className="folio__ingredient-name">
                                                            {swap?.omit ? <s>{ing.name}</s> : name}
                                                            {swap && (
                                                                <span className="swap-tag">{swap.omit ? 'Left out' : `Instead of ${ing.name.toLowerCase()}`}</span>
                                                            )}
                                                            {tag && (
                                                                <span className={cn('stock-tag', `stock-tag--${tag.tone}`)}>
                                                                    {tag.text}
                                                                </span>
                                                            )}
                                                            {level && (
                                                                <span className={cn('diet-flag', `diet-flag--${level}`)}>
                                                                    {[...new Set(flags.map((f) => (f.personId === data.myPersonId ? 'You' : f.name)))].join(', ')} ·{' '}
                                                                    {[...new Set(flags.map((f) => f.why.toLowerCase()))].join('; ')}
                                                                </span>
                                                            )}
                                                        </span>
                                                        {quantity && !swap?.omit && <span className="folio__ingredient-qty">{quantity}</span>}
                                                    </label>
                                                    <SwapDialog
                                                        ingredient={{ name: ing.name, quantity: ing.quantity ?? '' }}
                                                        chosen={swap}
                                                        problems={problems}
                                                        flags={swap ? [] : flags}
                                                        onChoose={(option) => chooseSwap(index, option)}
                                                    />
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}

                                <div className="folio__shop">
                                    <label className="book-filters__select">
                                        <span>Shop at</span>
                                        <select
                                            className="input input--compact"
                                            value={storeId}
                                            onChange={(e) => setStoreId(e.target.value)}
                                        >
                                            <option value="">No store</option>
                                            {data.stores.map((store) => (
                                                <option key={store.id} value={store.id}>
                                                    {store.name}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                    <Button variant="secondary" size="sm" loading={busy === 'list'} onClick={handleAddMissing}>
                                        Add missing items to list
                                    </Button>
                                </div>
                            </section>

                            <section className="folio__method" aria-label="Method">
                                <h3 className="section-title">Method</h3>
                                {shownSteps.length === 0 ? (
                                    <p className="muted">No steps written yet.</p>
                                ) : (
                                    <ol className="list-reset folio__steps">
                                        {shownSteps.map((step, index) => (
                                            <li key={index} className={cn(index < swapStepCount && 'folio__step--swap')}>
                                                <span className="folio__step-number" aria-hidden="true">
                                                    {index + 1}
                                                </span>
                                                <p>{step}</p>
                                            </li>
                                        ))}
                                    </ol>
                                )}
                            </section>
                        </div>

                        {nutrition && nutritionData && (
                            <NutritionPanel
                                householdId={householdId}
                                nutrition={nutrition}
                                ownNames={new Set(nutritionData.matches.keys())}
                                swapped={swaps.size > 0}
                            />
                        )}

                        {variations.length > 0 && (
                            <section className="folio__variations" aria-label="Variations">
                                <h3 className="section-title">Variations</h3>
                                <ul className="list-reset folio__variation-list">
                                    {variations.map((v) => (
                                        <li key={v.id}>
                                            <Link to={`${bookLink}/${v.id}`} className="folio__variation">
                                                <span className="folio__variation-title">{v.title}</span>
                                                <span className="muted">
                                                    {v.created_by && data.names.get(v.created_by)
                                                        ? `by ${data.names.get(v.created_by)}`
                                                        : ''}
                                                </span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                    </>
                )}

                {mode === 'read' && (
                    <MadeItGallery
                        householdId={householdId}
                        recipeId={recipe.id}
                        recipeTitle={recipe.title}
                        coverPath={recipe.photo_path}
                        names={data.names}
                        myPersonId={data.myPersonId}
                        canEditRecipe={canEdit}
                        canModerate={canManage}
                        onCoverChanged={data.refresh}
                    />
                )}

                <RecipeDiscussion
                    recipeId={recipe.id}
                    recipeTitle={recipe.title}
                    names={data.names}
                    myPersonId={data.myPersonId}
                    canModerate={canManage}
                />
            </article>
        </Stack>
    );
}
