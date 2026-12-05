import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import { Alert, Button, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { useRecipeBooks } from './booksApi';
import { CUISINES, CUISINE_LABELS, DIETS, DIET_LABELS, type Cuisine, type Diet } from './categories';
import { COURSES, COURSE_LABELS, type Course } from './courses';
import {
    draftFromImport,
    importRecipeFromUrl,
    type NewRecipe,
    type Recipe,
    type RecipeDraft,
    type RecipeIngredient,
    type RecipeStatus,
} from './kitchenApi';
import { PHOTO_ACCEPT, checkPhoto, type PhotoChange } from './recipePhotosApi';
import { formatIngredientLines, parseIngredients } from './recipeUtils';

export type RecipeFormMode = 'create' | 'edit' | 'variation';

interface RecipeFormProps {
    householdId: string;
    defaultStatus: RecipeStatus;
    canHouse: boolean;
    /** create: a new recipe. edit: change this one. variation: a new recipe based on this one. */
    mode?: RecipeFormMode;
    initial?: { recipe: Recipe; ingredients: RecipeIngredient[]; photoUrl: string | null };
    /** For a new recipe: start from an imported or library recipe instead of a blank form. */
    prefill?: RecipeDraft;
    /** Hide the "Import from a link" box, when the page already imported the recipe. */
    hideImport?: boolean;
    /** The book a new recipe starts in, when one is open. */
    defaultBookId?: string | null;
    onSave: (input: NewRecipe, photo: PhotoChange) => Promise<void>;
    onCancel: () => void;
}

function linesOf(ingredients: { name: string; quantity: string | null }[]): string {
    return ingredients.map((ing) => (ing.quantity ? `${ing.name} | ${ing.quantity}` : ing.name)).join('\n');
}

/** Whole minutes from a text box, or null when empty. */
function minutesFrom(text: string): number | null {
    if (text.trim() === '') return null;
    const n = Math.round(Number(text));
    return Number.isFinite(n) && n >= 0 ? n : null;
}

export function RecipeForm({
                               householdId,
                               defaultStatus,
                               canHouse,
                               mode = 'create',
                               initial,
                               prefill,
                               hideImport = false,
                               defaultBookId = null,
                               onSave,
                               onCancel,
                           }: RecipeFormProps) {
    const existing = initial?.recipe;
    const { books } = useRecipeBooks(householdId);
    const isVariation = mode === 'variation';
    const minutesText = (n: number | null | undefined) => (n != null ? String(n) : '');

    const [title, setTitle] = useState(
        existing ? (isVariation ? `${existing.title} (my version)` : existing.title) : prefill?.title ?? '',
    );
    const [description, setDescription] = useState(existing?.description ?? prefill?.description ?? '');
    const [course, setCourse] = useState<Course | ''>(existing?.course ?? prefill?.course ?? '');
    const [cuisine, setCuisine] = useState<Cuisine | ''>(existing?.cuisine ?? prefill?.cuisine ?? '');
    const [diets, setDiets] = useState<Diet[]>(existing?.diets ?? prefill?.diets ?? []);
    const [prep, setPrep] = useState(minutesText(existing ? existing.prep_minutes : prefill?.prepMinutes));
    const [cook, setCook] = useState(minutesText(existing ? existing.cook_minutes : prefill?.cookMinutes));
    const [servings, setServings] = useState(minutesText(existing ? existing.servings : prefill?.servings));
    // A variation starts on the to-try list unless a manager chooses otherwise
    const [status, setStatus] = useState<RecipeStatus>(
        existing && !isVariation ? existing.status : defaultStatus,
    );
    const [ingredientsText, setIngredientsText] = useState(
        existing ? formatIngredientLines(initial?.ingredients ?? []) : linesOf(prefill?.ingredients ?? []),
    );
    const [instructions, setInstructions] = useState(existing?.instructions ?? prefill?.instructions ?? '');
    const [sourceLink, setSourceLink] = useState(
        existing ? (isVariation ? '' : existing.source_url ?? '') : prefill?.sourceUrl ?? '',
    );
    const [book, setBook] = useState(existing?.book_id ?? defaultBookId ?? '');

    // Photo: a variation starts without one, so the original's photo isn't shared by accident.
    // A prefilled recipe brings its photo along, to be copied into the book on save.
    const [photo, setPhoto] = useState<PhotoChange>(
        prefill?.photoUrl ? { kind: 'url', url: prefill.photoUrl } : { kind: 'keep' },
    );
    const [newPhotoUrl, setNewPhotoUrl] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const keptPhotoUrl = mode === 'edit' ? initial?.photoUrl ?? null : null;
    const shownPhoto =
        photo.kind === 'set'
            ? newPhotoUrl
            : photo.kind === 'url'
              ? photo.url
              : photo.kind === 'clear'
                ? null
                : keptPhotoUrl;

    const [importLink, setImportLink] = useState('');
    const [importing, setImporting] = useState(false);
    const [importError, setImportError] = useState<string | null>(null);
    const [importNote, setImportNote] = useState<string | null>(null);

    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Release the preview of a picked photo when it's replaced or the form closes
    useEffect(() => {
        return () => {
            if (newPhotoUrl) URL.revokeObjectURL(newPhotoUrl);
        };
    }, [newPhotoUrl]);

    function toggleDiet(diet: Diet) {
        setDiets((prev) => (prev.includes(diet) ? prev.filter((d) => d !== diet) : [...prev, diet]));
    }

    function handlePhotoPick(e: ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const problem = checkPhoto(file);
        if (problem) {
            setError(problem);
            return;
        }
        setError(null);
        setPhoto({ kind: 'set', file });
        setNewPhotoUrl(URL.createObjectURL(file));
    }

    function removePhoto() {
        setNewPhotoUrl(null);
        setPhoto(keptPhotoUrl ? { kind: 'clear' } : { kind: 'keep' });
    }

    async function handleImport() {
        if (!importLink.trim()) return;

        setImporting(true);
        setImportError(null);
        setImportNote(null);
        try {
            const draft = draftFromImport(await importRecipeFromUrl(importLink));
            setTitle(draft.title);
            setDescription(draft.description ?? '');
            setServings(minutesText(draft.servings));
            setPrep(minutesText(draft.prepMinutes));
            setCook(minutesText(draft.cookMinutes));
            setIngredientsText(linesOf(draft.ingredients));
            setInstructions(draft.instructions);
            setSourceLink(draft.sourceUrl ?? '');
            if (draft.photoUrl) {
                setNewPhotoUrl(null);
                setPhoto({ kind: 'url', url: draft.photoUrl });
            }
            setImportNote(
                `Filled in from ${new URL(draft.sourceUrl ?? importLink).hostname}. Add a course and cuisine, check the details, then save.`,
            );
        } catch (err) {
            setImportError(getErrorMessage(err));
        } finally {
            setImporting(false);
        }
    }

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
            await onSave(
                {
                    householdId,
                    title: title.trim(),
                    status,
                    course: course || null,
                    servings: servings === '' ? null : Number(servings),
                    instructions,
                    ingredients: parseIngredients(ingredientsText),
                    sourceUrl: source || null,
                    description: description.trim() || null,
                    cuisine: cuisine || null,
                    diets,
                    prepMinutes: minutesFrom(prep),
                    cookMinutes: minutesFrom(cook),
                    basedOnId: isVariation ? existing?.id ?? null : null,
                    bookId: book || null,
                },
                photo,
            );
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    const submitLabel = mode === 'edit' ? 'Save changes' : isVariation ? 'Save as a new recipe' : 'Save recipe';

    return (
        <form className="recipe-form" onSubmit={handleSubmit}>
            <Stack gap="md">
                {isVariation && existing && (
                    <p className="recipe-form__intro">
                        Change anything you like. This saves as a new recipe, linked to{' '}
                        <em>{existing.title}</em>, which stays as it is.
                    </p>
                )}

                {mode === 'create' && !hideImport && (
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

                <div className="recipe-form__top">
                    <div className="recipe-form__photo">
                        {shownPhoto ? (
                            <img src={shownPhoto} alt="" className="recipe-form__photo-img" />
                        ) : (
                            <div className="recipe-form__photo-empty" aria-hidden="true">
                                No photo
                            </div>
                        )}
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept={PHOTO_ACCEPT}
                            hidden
                            onChange={handlePhotoPick}
                        />
                        <div className="recipe-form__photo-actions">
                            <Button type="button" variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
                                {shownPhoto ? 'Change photo' : 'Add photo'}
                            </Button>
                            {shownPhoto && (
                                <Button type="button" variant="ghost" size="sm" onClick={removePhoto}>
                                    Remove
                                </Button>
                            )}
                        </div>
                    </div>

                    <div className="recipe-form__main">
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

                        <FormField
                            label="Description"
                            htmlFor="recipeDescription"
                            hint="Optional. A line or two about the dish, shown under the title."
                        >
                            <textarea
                                id="recipeDescription"
                                className="input recipe-form__textarea recipe-form__textarea--short"
                                rows={2}
                                maxLength={500}
                                placeholder="Smoky, quick, and the kids actually eat the peppers."
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                            />
                        </FormField>
                    </div>
                </div>

                <div className="recipe-form__row">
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
                    <FormField label="Cuisine" htmlFor="recipeCuisine">
                        <select
                            id="recipeCuisine"
                            className="input"
                            value={cuisine}
                            onChange={(e) => setCuisine(e.target.value as Cuisine | '')}
                        >
                            <option value="">Not set</option>
                            {CUISINES.map((option) => (
                                <option key={option} value={option}>
                                    {CUISINE_LABELS[option]}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Prep (min)" htmlFor="recipePrep">
                        <Input
                            id="recipePrep"
                            type="number"
                            min={0}
                            max={2880}
                            placeholder="15"
                            value={prep}
                            onChange={(e) => setPrep(e.target.value)}
                        />
                    </FormField>
                    <FormField label="Cook (min)" htmlFor="recipeCook">
                        <Input
                            id="recipeCook"
                            type="number"
                            min={0}
                            max={2880}
                            placeholder="30"
                            value={cook}
                            onChange={(e) => setCook(e.target.value)}
                        />
                    </FormField>
                    <FormField label="Serves" htmlFor="recipeServings">
                        <Input
                            id="recipeServings"
                            type="number"
                            min={1}
                            placeholder="4"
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
                    <FormField label="Book" htmlFor="recipeBook">
                        <select
                            id="recipeBook"
                            className="input"
                            value={book}
                            onChange={(e) => setBook(e.target.value)}
                        >
                            <option value="">No book</option>
                            {books.map((option) => (
                                <option key={option.id} value={option.id}>
                                    {option.name}
                                </option>
                            ))}
                        </select>
                    </FormField>
                </div>

                <fieldset className="diet-picker">
                    <legend className="field__label">Dietary</legend>
                    <div className="diet-picker__options">
                        {DIETS.map((diet) => {
                            const on = diets.includes(diet);
                            return (
                                <button
                                    key={diet}
                                    type="button"
                                    className={cn('diet-chip', on && 'diet-chip--on')}
                                    aria-pressed={on}
                                    onClick={() => toggleDiet(diet)}
                                >
                                    {DIET_LABELS[diet]}
                                </button>
                            );
                        })}
                    </div>
                </fieldset>

                <FormField
                    label="Ingredients"
                    htmlFor="recipeIngredients"
                    hint="One per line, as name | quantity. Example: chicken thighs | 2 lb"
                >
          <textarea
              id="recipeIngredients"
              className="input recipe-form__textarea"
              rows={8}
              value={ingredientsText}
              onChange={(e) => setIngredientsText(e.target.value)}
          />
                </FormField>

                <FormField
                    label="Method"
                    htmlFor="recipeSteps"
                    hint="One step per line. Each line becomes a numbered step."
                >
          <textarea
              id="recipeSteps"
              className="input recipe-form__textarea"
              rows={8}
              maxLength={10000}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
          />
                </FormField>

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

                <div className="row">
                    <Button type="submit" loading={busy}>
                        {submitLabel}
                    </Button>
                    <Button variant="ghost" onClick={onCancel}>
                        Cancel
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
