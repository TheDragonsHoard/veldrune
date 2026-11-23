import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { Alert, Button, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { COURSES, COURSE_LABELS, type Course } from './courses';
import {
    importRecipeFromUrl,
    type NewRecipe,
    type Recipe,
    type RecipeIngredient,
    type RecipeStatus,
} from './kitchenApi';
import { formatIngredientLines, parseIngredients } from './recipeUtils';

interface RecipeFormProps {
    householdId: string;
    defaultStatus: RecipeStatus;
    canHouse: boolean;
    /** When set, the form edits this recipe instead of creating one. */
    initial?: { recipe: Recipe; ingredients: RecipeIngredient[] };
    onSave: (input: NewRecipe) => Promise<void>;
    onCancel: () => void;
}

export function RecipeForm({
                               householdId,
                               defaultStatus,
                               canHouse,
                               initial,
                               onSave,
                               onCancel,
                           }: RecipeFormProps) {
    const existing = initial?.recipe;
    const isEditing = Boolean(existing);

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
            setImportNote(
                `Filled in from ${new URL(recipe.sourceUrl).hostname}. Check the details, then save.`,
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
