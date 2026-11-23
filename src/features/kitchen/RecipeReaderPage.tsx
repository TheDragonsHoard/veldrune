import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, FormField, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { HouseholdShell } from '../households/HouseholdShell';
import { useAccess } from '../members';
import { RecipeForm } from './RecipeForm';
import {
    addRecipeToShopping,
    deleteRecipe,
    setRecipeStatus,
    updateRecipe,
    type NewRecipe,
    type ShoppingAddResult,
} from './kitchenApi';
import { courseLabelOf, stepsOf } from './recipeUtils';
import { useRecipes } from './useRecipes';

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

export function RecipeReaderPage() {
    return (
        <HouseholdShell>
            {(household) => <Reader householdId={household.id} />}
        </HouseholdShell>
    );
}

function summarizeShopping(title: string, result: ShoppingAddResult): string {
    const total = result.added + result.inPantry + result.alreadyListed;
    if (total === 0) return `${title} has no ingredients to add.`;
    if (result.added === 0) return `You have everything for ${title}.`;

    const parts: string[] = [`${result.added} added to the shopping list`];
    if (result.inPantry) parts.push(`${result.inPantry} already in the pantry`);
    if (result.alreadyListed) parts.push(`${result.alreadyListed} already on the list`);
    return `${title}: ${parts.join(', ')}.`;
}

function Reader({ householdId }: { householdId: string }) {
    const { recipeId = '' } = useParams<{ recipeId: string }>();
    const navigate = useNavigate();
    const access = useAccess(householdId);
    const data = useRecipes(householdId);
    const canManage = access.can('manage_content');

    const [editing, setEditing] = useState(false);
    const [ticked, setTicked] = useState<number[]>([]);
    const [storeId, setStoreId] = useState('');
    const [busy, setBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);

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

    if (!recipe) {
        return (
            <Stack gap="md">
                <Alert tone="error">That recipe isn't in this household's book.</Alert>
                <Link to={`/h/${householdId}/kitchen`} className="link">
                    ← Back to the recipe book
                </Link>
            </Stack>
        );
    }

    const ingredients = data.ingredientsByRecipe.get(recipe.id) ?? [];
    const steps = stepsOf(recipe.instructions);
    const canEdit = canManage || (recipe.created_by === data.myPersonId && recipe.status === 'to_try');
    const canDelete = recipe.created_by === data.myPersonId || canManage;

    function toggleTick(index: number) {
        setTicked((prev) =>
            prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index],
        );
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

    async function handleUpdate(input: NewRecipe) {
        await updateRecipe(recipe!.id, input);
        setEditing(false);
        setNotice({ tone: 'success', text: `Saved changes to ${input.title}.` });
        await data.refresh();
    }

    async function handleDelete() {
        if (!window.confirm(`Delete ${recipe!.title} from the book?`)) return;
        setBusy('delete');
        try {
            await deleteRecipe(recipe!.id);
            navigate(`/h/${householdId}/kitchen`, { replace: true });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
            setBusy(null);
        }
    }

    return (
        <Stack gap="lg">
            <Link to={`/h/${householdId}/kitchen`} className="link">
                ← Back to the recipe book
            </Link>

            <header className="reader-head">
                <p className="eyebrow">{courseLabelOf(recipe)}</p>
                <h2 className="reader-head__title">{recipe.title}</h2>

                <p className="muted reader-head__meta">
                    {recipe.servings ? `Serves ${recipe.servings} · ` : ''}
                    {ingredients.length} ingredient{ingredients.length === 1 ? '' : 's'} ·{' '}
                    <span className={cn(recipe.status === 'house' && 'pill pill--warn')}>
            {recipe.status === 'house' ? 'House recipe' : 'To try'}
          </span>
                </p>

                {recipe.source_url && (
                    <a className="link" href={recipe.source_url} target="_blank" rel="noopener noreferrer">
                        View original recipe ↗
                    </a>
                )}
            </header>

            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            {editing ? (
                <div className="reader-panel">
                    <RecipeForm
                        householdId={householdId}
                        defaultStatus={recipe.status}
                        canHouse={canManage}
                        initial={{ recipe, ingredients }}
                        onSave={handleUpdate}
                        onCancel={() => setEditing(false)}
                    />
                </div>
            ) : (
                <>
                    <div className="reader-actions">
                        <FormField label="Shop at" htmlFor="readerStore">
                            <select
                                id="readerStore"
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
                        </FormField>

                        <Button variant="secondary" size="sm" loading={busy === 'list'} onClick={handleAddMissing}>
                            Add missing items to list
                        </Button>

                        {canEdit && (
                            <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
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

                        {canDelete && (
                            <Button variant="ghost" size="sm" loading={busy === 'delete'} onClick={handleDelete}>
                                Delete
                            </Button>
                        )}
                    </div>

                    <div className="reader-layout">
                        <section className="reader-panel" aria-label="Ingredients">
                            <div className="reader-panel__head">
                                <h3 className="course-group__label">Ingredients</h3>
                                {ticked.length > 0 && (
                                    <Button variant="ghost" size="sm" onClick={() => setTicked([])}>
                                        Clear ticks
                                    </Button>
                                )}
                            </div>

                            {ingredients.length === 0 ? (
                                <p className="muted">No ingredients listed.</p>
                            ) : (
                                <ul className="list-reset reader-ingredients">
                                    {ingredients.map((ing, index) => {
                                        const done = ticked.includes(index);
                                        return (
                                            <li key={`${ing.name}-${index}`} className={cn(done && 'reader-ingredients__done')}>
                                                <label>
                                                    <input type="checkbox" checked={done} onChange={() => toggleTick(index)} />
                                                    <span>
                            {ing.quantity && <span className="muted">{ing.quantity} </span>}
                                                        {ing.name}
                          </span>
                                                </label>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </section>

                        <section className="reader-panel" aria-label="Method">
                            <h3 className="course-group__label">Method</h3>
                            {steps.length === 0 ? (
                                <p className="muted">No steps written yet.</p>
                            ) : (
                                <ol className="reader-steps">
                                    {steps.map((step, index) => (
                                        <li key={index}>{step}</li>
                                    ))}
                                </ol>
                            )}
                        </section>
                    </div>
                </>
            )}
        </Stack>
    );
}
