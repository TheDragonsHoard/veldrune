import { useCallback, useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Alert, Button, Card, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { useAccess } from '../members';
import { fetchStores, type Store } from '../shopping/shoppingApi';
import { COURSES, COURSE_LABELS, GROUP_ORDER, groupLabel, type Course } from './courses';
import {
    addRecipeToShopping,
    deleteRecipe,
    fetchRecipeIngredients,
    fetchRecipes,
    importRecipeFromUrl,
    saveRecipe,
    setRecipeCourse,
    setRecipeStatus,
    updateRecipe,
    type NewRecipe,
    type Recipe,
    type RecipeIngredient,
    type RecipeStatus,
    type ShoppingAddResult,
} from './kitchenApi';

interface RecipesTabProps {
    householdId: string;
    status: RecipeStatus;
}

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

const STATUS_COPY: Record<RecipeStatus, { title: string; blurb: string }> = {
    to_try: {
        title: 'Recipes to try',
        blurb: 'Ideas the household wants to cook. Anyone can add one.',
    },
    house: {
        title: 'House recipes',
        blurb: 'Tested and approved for the household.',
    },
};

/** Describes what happened to each ingredient, in plain language. */
function summarizeShopping(title: string, result: ShoppingAddResult): string {
    const total = result.added + result.inPantry + result.alreadyListed;
    if (total === 0) return `${title} has no ingredients to add.`;

    const parts: string[] = [];
    if (result.added) parts.push(`${result.added} added to the shopping list`);
    if (result.inPantry) parts.push(`${result.inPantry} already in the pantry`);
    if (result.alreadyListed) parts.push(`${result.alreadyListed} already on the list`);

    if (result.added === 0) return `You have everything for ${title}: ${parts.join(', ')}.`;
    return `${title}: ${parts.join(', ')}.`;
}

export function RecipesTab({ householdId, status }: RecipesTabProps) {
    const access = useAccess(householdId);
    const canManage = access.can('manage_content');

    const [recipes, setRecipes] = useState<Recipe[]>([]);
    const [ingredients, setIngredients] = useState<RecipeIngredient[]>([]);
    const [stores, setStores] = useState<Store[]>([]);
    const [myPersonId, setMyPersonId] = useState<string | null>(null);
    const [storeId, setStoreId] = useState('');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState<Notice | null>(null);

    const load = useCallback(async () => {
        try {
            const [allRecipes, storeList, me] = await Promise.all([
                fetchRecipes(householdId),
                fetchStores(householdId),
                fetchMyPersonId(),
            ]);
            const ings = await fetchRecipeIngredients(allRecipes.map((r) => r.id));
            setRecipes(allRecipes);
            setIngredients(ings);
            setStores(storeList);
            setMyPersonId(me);
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setLoading(false);
        }
    }, [householdId]);

    useEffect(() => {
        void load();
    }, [load]);

    async function attempt(action: () => Promise<unknown>, success?: string) {
        setNotice(null);
        try {
            await action();
            if (success) setNotice({ tone: 'success', text: success });
            await load();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        }
    }

    /** Saves edits. Throws on failure so the form can show the message. */
    async function handleUpdate(recipeId: string, input: NewRecipe) {
        await updateRecipe(recipeId, input);
        setEditingId(null);
        setNotice({ tone: 'success', text: `Saved changes to ${input.title}.` });
        await load();
    }

    async function handleAddToList(recipe: Recipe) {
        setNotice(null);
        try {
            const result = await addRecipeToShopping(recipe.id, storeId || null);
            setNotice({ tone: 'success', text: summarizeShopping(recipe.title, result) });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        }
    }

    function handleDelete(recipe: Recipe) {
        if (!window.confirm(`Delete ${recipe.title}?`)) return;
        void attempt(() => deleteRecipe(recipe.id), `${recipe.title} deleted.`);
    }

    const visible = useMemo(() => recipes.filter((r) => r.status === status), [recipes, status]);

    const groups = useMemo(
        () =>
            GROUP_ORDER.map((key) => ({
                key,
                label: groupLabel(key),
                items: visible.filter((r) => (r.course ?? 'unsorted') === key),
            })).filter((group) => group.items.length > 0),
        [visible],
    );

    const copy = STATUS_COPY[status];

    return (
        <Card elevated>
            <Stack gap="lg">
                <header className="page-heading">
                    <p className="eyebrow">Recipes</p>
                    <h2>{copy.title}</h2>
                    <p className="muted">{copy.blurb}</p>
                </header>

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

                <div className="recipe-toolbar">
                    <FormField label="Shop at" htmlFor="recipeStore">
                        <select
                            id="recipeStore"
                            className="input"
                            value={storeId}
                            onChange={(e) => setStoreId(e.target.value)}
                        >
                            <option value="">No store</option>
                            {stores.map((store) => (
                                <option key={store.id} value={store.id}>
                                    {store.name}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <Button variant="secondary" size="sm" onClick={() => setShowForm((open) => !open)}>
                        {showForm ? 'Close' : 'New recipe'}
                    </Button>
                </div>

                {showForm && (
                    <RecipeForm
                        householdId={householdId}
                        defaultStatus={status}
                        canHouse={canManage}
                        onSave={async (input) => {
                            await attempt(() => saveRecipe(input), `Saved ${input.title}.`);
                            setShowForm(false);
                        }}
                        onCancel={() => setShowForm(false)}
                    />
                )}

                {loading ? null : visible.length === 0 ? (
                    <p className="muted">
                        {status === 'to_try'
                            ? 'No recipes to try yet. Add one above.'
                            : 'No house recipes yet.'}
                    </p>
                ) : (
                    groups.map((group) => (
                        <section key={group.key} className="course-group" aria-label={group.label}>
                            <header className="course-group__header">
                                <h3 className="course-group__label">{group.label}</h3>
                                <span className="muted course-group__count">
                  {group.items.length} recipe{group.items.length === 1 ? '' : 's'}
                </span>
                            </header>

                            <ul className="list-reset recipe-list">
                                {group.items.map((recipe) => {
                                    const expanded = expandedId === recipe.id;
                                    const editing = editingId === recipe.id;
                                    const items = ingredients.filter((i) => i.recipe_id === recipe.id);
                                    const canDelete = recipe.created_by === myPersonId || canManage;
                                    const canEdit =
                                        canManage || (recipe.created_by === myPersonId && recipe.status === 'to_try');

                                    return (
                                        <li key={recipe.id} className="recipe-card">
                                            {editing ? (
                                                <div className="recipe-card__editor">
                                                    <RecipeForm
                                                        householdId={householdId}
                                                        defaultStatus={recipe.status}
                                                        canHouse={canManage}
                                                        initial={{ recipe, ingredients: items }}
                                                        onSave={(input) => handleUpdate(recipe.id, input)}
                                                        onCancel={() => setEditingId(null)}
                                                    />
                                                </div>
                                            ) : (
                                                <>
                                                    <button
                                                        type="button"
                                                        className="recipe-card__head"
                                                        aria-expanded={expanded}
                                                        onClick={() => setExpandedId(expanded ? null : recipe.id)}
                                                    >
                                                        <span className="recipe-card__title">{recipe.title}</span>
                                                        <span className="muted recipe-card__meta">
                              {recipe.servings ? `Serves ${recipe.servings} · ` : ''}
                                                            {items.length} ingredient{items.length === 1 ? '' : 's'}
                            </span>
                                                    </button>

                                                    {expanded && (
                                                        <div className="recipe-card__body">
                                                            {canEdit && (
                                                                <FormField label="Course" htmlFor={`course-${recipe.id}`}>
                                                                    <select
                                                                        id={`course-${recipe.id}`}
                                                                        className="input input--compact"
                                                                        value={recipe.course ?? ''}
                                                                        onChange={(e) => {
                                                                            const next = (e.target.value || null) as Course | null;
                                                                            void attempt(
                                                                                () => setRecipeCourse(recipe.id, next),
                                                                                `${recipe.title} moved to ${next ? COURSE_LABELS[next] : 'Not sorted'}.`,
                                                                            );
                                                                        }}
                                                                    >
                                                                        <option value="">Not sorted</option>
                                                                        {COURSES.map((course) => (
                                                                            <option key={course} value={course}>
                                                                                {COURSE_LABELS[course]}
                                                                            </option>
                                                                        ))}
                                                                    </select>
                                                                </FormField>
                                                            )}

                                                            {items.length > 0 && (
                                                                <ul className="list-reset recipe-ingredients">
                                                                    {items.map((ing, index) => (
                                                                        <li key={`${ing.name}-${index}`}>
                                                                            {ing.quantity && <span className="muted">{ing.quantity} </span>}
                                                                            {ing.name}
                                                                        </li>
                                                                    ))}
                                                                </ul>
                                                            )}

                                                            {recipe.instructions && (
                                                                <p className="recipe-card__steps">{recipe.instructions}</p>
                                                            )}

                                                            {recipe.source_url && (
                                                                <a
                                                                    className="link"
                                                                    href={recipe.source_url}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                >
                                                                    View original recipe ↗
                                                                </a>
                                                            )}

                                                            <div className="recipe-card__actions">
                                                                <Button
                                                                    variant="secondary"
                                                                    size="sm"
                                                                    onClick={() => handleAddToList(recipe)}
                                                                >
                                                                    Add missing items to list
                                                                </Button>

                                                                {canEdit && (
                                                                    <Button
                                                                        variant="secondary"
                                                                        size="sm"
                                                                        onClick={() => {
                                                                            setEditingId(recipe.id);
                                                                            setExpandedId(recipe.id);
                                                                        }}
                                                                    >
                                                                        Edit recipe
                                                                    </Button>
                                                                )}

                                                                {canManage && status === 'to_try' && (
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={() =>
                                                                            void attempt(
                                                                                () => setRecipeStatus(recipe.id, 'house'),
                                                                                `${recipe.title} is now a house recipe.`,
                                                                            )
                                                                        }
                                                                    >
                                                                        Make house recipe
                                                                    </Button>
                                                                )}

                                                                {canManage && status === 'house' && (
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={() =>
                                                                            void attempt(
                                                                                () => setRecipeStatus(recipe.id, 'to_try'),
                                                                                `${recipe.title} moved back to to-try.`,
                                                                            )
                                                                        }
                                                                    >
                                                                        Move to try list
                                                                    </Button>
                                                                )}

                                                                {canDelete && (
                                                                    <Button variant="ghost" size="sm" onClick={() => handleDelete(recipe)}>
                                                                        Delete
                                                                    </Button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    )}
                                                </>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    ))
                )}
            </Stack>
        </Card>
    );
}

interface RecipeFormProps {
    householdId: string;
    defaultStatus: RecipeStatus;
    canHouse: boolean;
    /** When set, the form edits this recipe instead of creating one. */
    initial?: { recipe: Recipe; ingredients: RecipeIngredient[] };
    onSave: (input: NewRecipe) => Promise<void>;
    onCancel: () => void;
}

/** One ingredient per line, written as "name | quantity". The quantity is optional. */
function parseIngredients(text: string): { name: string; quantity: string }[] {
    return text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
            const [name, ...rest] = line.split('|');
            return { name: name.trim(), quantity: rest.join('|').trim() };
        })
        .filter((ing) => ing.name.length > 0);
}

function formatIngredientLines(ings: RecipeIngredient[]): string {
    return ings
        .map((ing) => (ing.quantity ? `${ing.name} | ${ing.quantity}` : ing.name))
        .join('\n');
}

function RecipeForm({
                        householdId,
                        defaultStatus,
                        canHouse,
                        initial,
                        onSave,
                        onCancel,
                    }: RecipeFormProps) {
    const existing = initial?.recipe;

    const [title, setTitle] = useState(existing?.title ?? '');
    const [course, setCourse] = useState<Course | ''>(existing?.course ?? '');
    const [servings, setServings] = useState(existing?.servings ? String(existing.servings) : '');
    const [status, setStatus] = useState<RecipeStatus>(existing?.status ?? defaultStatus);
    const [ingredientsText, setIngredientsText] = useState(
        formatIngredientLines(initial?.ingredients ?? []),
    );
    const [instructions, setInstructions] = useState(existing?.instructions ?? '');
    const [sourceLink, setSourceLink] = useState(existing?.source_url ?? '');

    const [importLink, setImportLink] = useState('');
    const [importing, setImporting] = useState(false);
    const [importError, setImportError] = useState<string | null>(null);
    const [importNote, setImportNote] = useState<string | null>(null);

    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const isEditing = Boolean(existing);

    async function handleImport() {
        if (!importLink.trim()) return;

        setImporting(true);
        setImportError(null);
        setImportNote(null);
        try {
            const recipe = await importRecipeFromUrl(importLink);
            setTitle(recipe.title);
            setServings(recipe.servings === null ? '' : String(recipe.servings));
            setIngredientsText(
                recipe.ingredients
                    .map((ing) => (ing.quantity ? `${ing.name} | ${ing.quantity}` : ing.name))
                    .join('\n'),
            );
            setInstructions(recipe.instructions);
            setSourceLink(recipe.sourceUrl);
            setImportNote(`Filled in from ${new URL(recipe.sourceUrl).hostname}. Check the details, then save.`);
        } catch (err) {
            setImportError(getErrorMessage(err));
        } finally {
            setImporting(false);
        }
    }

    // Pressing Enter in the link box imports instead of submitting the whole form
    function handleImportKey(e: KeyboardEvent<HTMLInputElement>) {
        if (e.key === 'Enter') {
            e.preventDefault();
            void handleImport();
        }
    }

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError(null);

        if (!title.trim()) {
            setError('Give the recipe a title.');
            return;
        }

        const source = sourceLink.trim();
        if (source && !/^https?:\/\//i.test(source)) {
            setError('The source link must start with http:// or https://');
            return;
        }

        setBusy(true);
        try {
            await onSave({
                householdId,
                title: title.trim(),
                status,
                course: course || null,
                servings: servings === '' ? null : Number(servings),
                instructions,
                ingredients: parseIngredients(ingredientsText),
                sourceUrl: source || null,
            });
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <form className="recipe-form" onSubmit={handleSubmit}>
            <Stack gap="md">
                {!isEditing && (
                    <>
                        <div className="recipe-import">
                            <FormField label="Import from a link" htmlFor="recipeLink">
                                <Input
                                    id="recipeLink"
                                    type="url"
                                    placeholder="https://example.com/chili-recipe"
                                    value={importLink}
                                    onChange={(e) => setImportLink(e.target.value)}
                                    onKeyDown={handleImportKey}
                                />
                            </FormField>
                            <Button
                                variant="secondary"
                                loading={importing}
                                disabled={!importLink.trim()}
                                onClick={() => void handleImport()}
                            >
                                Fill from link
                            </Button>
                        </div>

                        {importError && <Alert tone="error">{importError}</Alert>}
                        {importNote && <Alert tone="success">{importNote}</Alert>}
                    </>
                )}

                {error && <Alert tone="error">{error}</Alert>}

                <div className="recipe-form__row">
                    <FormField label="Title" htmlFor="recipeTitle">
                        <Input
                            id="recipeTitle"
                            required
                            maxLength={120}
                            placeholder="Sheet-pan chicken fajitas"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                        />
                    </FormField>
                    <FormField label="Course" htmlFor="recipeCourse">
                        <select
                            id="recipeCourse"
                            className="input"
                            value={course}
                            onChange={(e) => setCourse(e.target.value as Course | '')}
                        >
                            <option value="">Not sorted</option>
                            {COURSES.map((option) => (
                                <option key={option} value={option}>
                                    {COURSE_LABELS[option]}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Serves" htmlFor="recipeServings">
                        <Input
                            id="recipeServings"
                            type="number"
                            min={1}
                            placeholder="Optional"
                            value={servings}
                            onChange={(e) => setServings(e.target.value)}
                        />
                    </FormField>
                    <FormField label="Type" htmlFor="recipeStatus">
                        <select
                            id="recipeStatus"
                            className="input"
                            value={status}
                            onChange={(e) => setStatus(e.target.value as RecipeStatus)}
                        >
                            <option value="to_try">To try</option>
                            {canHouse && <option value="house">House recipe</option>}
                        </select>
                    </FormField>
                </div>

                <FormField
                    label="Source link"
                    htmlFor="recipeSource"
                    hint="Optional. Where you found the recipe, so you can find it again."
                >
                    <Input
                        id="recipeSource"
                        type="url"
                        maxLength={2000}
                        placeholder="https://"
                        value={sourceLink}
                        onChange={(e) => setSourceLink(e.target.value)}
                    />
                </FormField>

                <FormField
                    label="Ingredients"
                    htmlFor="recipeIngredients"
                    hint="One per line, as name | quantity. Example: chicken thighs | 2 lb"
                >
          <textarea
              id="recipeIngredients"
              className="input recipe-form__textarea"
              rows={6}
              value={ingredientsText}
              onChange={(e) => setIngredientsText(e.target.value)}
          />
                </FormField>

                <FormField label="Instructions" htmlFor="recipeSteps" hint="Optional">
          <textarea
              id="recipeSteps"
              className="input recipe-form__textarea"
              rows={5}
              maxLength={10000}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
          />
                </FormField>

                <div className="row">
                    <Button type="submit" loading={busy}>
                        {isEditing ? 'Save changes' : 'Save recipe'}
                    </Button>
                    <Button variant="ghost" onClick={onCancel}>
                        Cancel
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
