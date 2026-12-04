import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Spinner, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useProfiles } from '../health/healthApi';
import { applySwaps, swapSteps, type SwapOption } from '../health/swaps';
import { problemsFor } from '../health/tailor';
import { TailorPanel } from '../health/TailorPanel';
import { useEating } from '../health/useEating';
import { HouseholdShell } from '../households/HouseholdShell';
import { useAccess } from '../members';
import { ShareDialog } from '../messages/ShareDialog';
import { NutritionPanel } from '../nutrition/NutritionPanel';
import { useNutritionData } from '../nutrition/nutritionApi';
import { recipeNutrition } from '../nutrition/nutritionMath';
import { CookDialog } from './CookDialog';
import { addRecipeToShopping, deleteRecipe, saveRecipe, setRecipeStatus, updateRecipe, type NewRecipe, type PantryItem } from './kitchenApi';
import { LowAfterCooking } from './LowAfterCooking';
import { MadeItGallery } from './MadeItGallery';
import { FolioHeader } from './recipe/FolioHeader';
import { IngredientsSection } from './recipe/IngredientsSection';
import { MethodSection, VariationsSection } from './recipe/MethodSection';
import { RecipeDiscussion } from './RecipeDiscussion';
import { RecipeForm } from './RecipeForm';
import { applyPhotoChange, type PhotoChange } from './recipePhotosApi';
import { stepsOf } from './recipeUtils';
import { summarizeShopping } from './shoppingSummary';
import { usePantryStock } from './usePantryStock';
import { useRecipes } from './useRecipes';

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
                <FolioHeader recipe={recipe} photoUrl={photoUrl} bookLink={bookLink} original={original} addedBy={addedBy} />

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
                            <IngredientsSection
                                ingredients={ingredients}
                                stock={pantry.stock}
                                ticked={ticked}
                                onToggleTick={toggleTick}
                                onClearTicks={() => setTicked([])}
                                swaps={swaps}
                                onSwap={chooseSwap}
                                onUndoSwaps={() => setSwaps(new Map())}
                                versionTitle={versionTitle}
                                onSaveVersion={handleSaveVersion}
                                eating={who.eating}
                                problems={problems}
                                myPersonId={data.myPersonId}
                                stores={data.stores}
                                storeId={storeId}
                                onStoreChange={setStoreId}
                                addingMissing={busy === 'list'}
                                onAddMissing={handleAddMissing}
                            />

                            <MethodSection steps={shownSteps} swapStepCount={swapStepCount} />
                        </div>

                        {nutrition && nutritionData && (
                            <NutritionPanel
                                householdId={householdId}
                                nutrition={nutrition}
                                ownNames={new Set(nutritionData.matches.keys())}
                                swapped={swaps.size > 0}
                            />
                        )}

                        <VariationsSection variations={variations} bookLink={bookLink} names={data.names} />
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
