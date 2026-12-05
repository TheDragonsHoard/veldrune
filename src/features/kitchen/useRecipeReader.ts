import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useProfiles } from '../health/healthApi';
import { applySwaps, swapSteps, type SwapOption } from '../health/swaps';
import { problemsFor } from '../health/tailor';
import { useEating } from '../health/useEating';
import { useNutritionData } from '../nutrition/nutritionApi';
import { recipeNutrition } from '../nutrition/nutritionMath';
import { useAccess } from '../members';
import {
    addRecipeToShopping,
    deleteRecipe,
    saveRecipe,
    setRecipeStatus,
    updateRecipe,
    type NewRecipe,
    type PantryItem,
    type Recipe,
} from './kitchenApi';
import { applyPhotoChange, type PhotoChange } from './recipePhotosApi';
import { stepsOf } from './recipeUtils';
import { summarizeShopping } from './shoppingSummary';
import { usePantryStock } from './usePantryStock';
import type { RecipesData } from './useRecipes';

type Mode = 'read' | 'edit' | 'variation';

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

/**
 * One recipe's reading state: edit and variation modes, ingredient ticks, the
 * pantry list it adds, previewed swaps, nutrition and the actions that save
 * them. RecipeReaderPage keeps loading the book and drawing the page.
 */
export function useRecipeReader(householdId: string, recipe: Recipe, data: RecipesData) {
    const confirm = useConfirm();
    const navigate = useNavigate();
    const access = useAccess(householdId);
    const pantry = usePantryStock(householdId, recipe.id);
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

    // Recipe pages build their links from bookLink, so it stays the plain base
    const bookLink = `/h/${householdId}/kitchen`;
    const bookListLink = `/h/${householdId}/kitchen?tab=book`;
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
        const newId = await saveRecipe({
            householdId,
            title,
            status: 'to_try',
            course: recipe.course,
            servings: recipe.servings,
            instructions: shownSteps.join('\n'),
            ingredients: preview.ingredients,
            sourceUrl: recipe.source_url,
            description: recipe.description,
            cuisine: recipe.cuisine,
            diets: recipe.diets,
            prepMinutes: recipe.prep_minutes,
            cookMinutes: recipe.cook_minutes,
            basedOnId: recipe.id,
            bookId: recipe.book_id,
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

    function clearTicks() {
        setTicked([]);
    }

    function undoSwaps() {
        setSwaps(new Map());
    }

    async function handleAddMissing() {
        setBusy('list');
        setNotice(null);
        try {
            const result = await addRecipeToShopping(recipe.id, storeId || null);
            setNotice({ tone: 'success', text: summarizeShopping(recipe.title, result) });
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
            await setRecipeStatus(recipe.id, next);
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
        await updateRecipe(recipe.id, input);
        setMode('read');
        try {
            await applyPhotoChange(householdId, recipe.id, photo);
            setNotice({ tone: 'success', text: `Saved changes to ${input.title}.` });
        } catch (err) {
            setNotice({ tone: 'error', text: photoErrorText(err) });
        }
        await data.refresh();
    }

    /** Saves the edited copy as a new recipe linked to this one, then opens it. */
    async function handleVariation(input: NewRecipe, photo: PhotoChange) {
        const newId = await saveRecipe({ ...input, basedOnId: recipe.id });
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
        if (!await confirm(`Delete ${recipe.title} from the book? Its discussion will be deleted too.${extra}`)) return;
        setBusy('delete');
        try {
            await deleteRecipe(recipe);
            navigate(bookListLink, { replace: true });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
            setBusy(null);
        }
    }

    return {
        mode,
        setMode,
        notice,
        setNotice,
        busy,
        ticked,
        toggleTick,
        clearTicks,
        undoSwaps,
        storeId,
        setStoreId,
        lowAfterCook,
        setLowAfterCook,
        swaps,
        chooseSwap,
        profiles,
        who,
        nutritionData,
        pantryStock: pantry.stock,
        bookLink,
        ingredients,
        steps,
        photoUrl,
        canManage,
        canEdit,
        canDelete,
        original,
        variations,
        addedBy,
        preview,
        problems,
        anyNeeds,
        shownSteps,
        nutrition,
        swapStepCount,
        versionTitle,
        handleSaveVersion,
        handleAddMissing,
        handleStatus,
        handleUpdate,
        handleVariation,
        handleDelete,
    };
}

function photoErrorText(err: unknown): string {
    return `The recipe saved, but the photo didn't: ${getErrorMessage(err)}`;
}
