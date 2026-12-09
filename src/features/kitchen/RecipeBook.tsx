import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, Spinner, Stack } from '../../components/ui';
import { useProfiles } from '../health/healthApi';
import { recipeFit, type RecipeFit } from '../health/tailor';
import { eatingFrom, useEating } from '../health/useEating';
import { useAccess } from '../members';
import { useAutoLookup, useNutritionData } from '../nutrition/nutritionApi';
import { recipeNutrition, type Nutrition } from '../nutrition/nutritionMath';
import { bookCandidates, useSuggestions } from '../suggest/suggestApi';
import { SuggestionList } from '../suggest/SuggestionList';
import { BookShelf } from './book/BookShelf';
import { useRecipeBooks } from './booksApi';
import { BookChapters } from './book/BookChapters';
import { BookFilters } from './book/BookFilters';
import { COURSE_KEYS, FIT_OK, NUTRITION_FILTERS, ROMAN, sortRecipes, type FitFilter, type SortKey, type StatusFilter } from './book/bookOptions';
import { TIME_FILTERS, isCuisine, isDiet, type Diet } from './categories';
import { GROUP_ORDER, groupLabel } from './courses';
import { saveRecipe, totalMinutes } from './kitchenApi';
import { RecipeForm } from './RecipeForm';
import { applyPhotoChange } from './recipePhotosApi';
import { courseKey, matchesQuery } from './recipeUtils';
import { useRecipes } from './useRecipes';

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

/** The recipe book, as the Kitchen tab's Recipe book section. */
export function RecipeBook({ householdId, householdName }: { householdId: string; householdName: string }) {
    const access = useAccess(householdId);
    const data = useRecipes(householdId);
    const canManage = access.can('manage_content');

    // Search, filters and sort live in the address, so refreshing keeps the same view
    const [params, setParams] = useSearchParams();
    const [creating, setCreating] = useState(false);
    const [notice, setNotice] = useState<Notice | null>(null);
    const { profiles } = useProfiles(householdId);
    const who = useEating(profiles);
    const anyNeeds = profiles.some((p) => p.diets.length || p.allergies.length || p.avoid.length || p.conditions.length);

    const query = params.get('q') ?? '';
    const rawStatus = params.get('status');
    const status: StatusFilter = rawStatus === 'to_try' || rawStatus === 'house' ? rawStatus : 'all';
    const rawCourse = params.get('course');
    const course = rawCourse && COURSE_KEYS.includes(rawCourse) ? rawCourse : 'all';
    const rawCuisine = params.get('cuisine');
    const cuisine = isCuisine(rawCuisine) ? rawCuisine : '';
    const diets = useMemo(
        () => (params.get('diet') ?? '').split(',').filter(isDiet),
        [params],
    );
    const timeFilter = TIME_FILTERS.find((t) => t.key === params.get('time')) ?? null;
    const rawSort = params.get('sort');
    const sort: SortKey = rawSort === 'newest' || rawSort === 'quickest' || rawSort === 'value' ? rawSort : 'az';
    const rawFit = params.get('fits');
    const fitFilter: FitFilter = anyNeeds && (rawFit === 'ok' || rawFit === 'swaps') ? rawFit : 'all';
    const eatingParam = params.get('eating');
    const nutritionFilter = NUTRITION_FILTERS.find((f) => f.key === params.get('nutrition')) ?? null;
    const { books, refresh: refreshBooks } = useRecipeBooks(householdId);
    const bookParam = params.get('book');
    const activeBook = books.find((book) => book.id === bookParam) ?? null;

    // Nutrition per serving for recipes that say how many they serve (nutrition_phase43)
    const nutritionData = useNutritionData(householdId);
    const { perServing, unknown } = useMemo(() => {
        const map = new Map<string, Nutrition>();
        const names: string[] = [];
        if (!nutritionData) return { perServing: map, unknown: names };
        for (const r of data.recipes) {
            const ingredients = data.ingredientsByRecipe.get(r.id) ?? [];
            if (ingredients.length === 0) continue;
            const n = recipeNutrition(ingredients, r.servings, nutritionData.foods, nutritionData.matches);
            for (const i of n.ingredients) if (i.problem === 'not found') names.push(i.name);
            if (r.servings && n.counted > 0) map.set(r.id, n.perServing);
        }
        return { perServing: map, unknown: names };
    }, [nutritionData, data.recipes, data.ingredientsByRecipe]);
    // Ingredients the built-in table doesn't know are looked up on USDA by themselves
    useAutoLookup(householdId, unknown);

    // Suggestions for who's eating (suggest/): the shelf, and costs for Best value
    const candidates = useMemo(
        () => (data.loading ? null : bookCandidates(data.recipes, data.ingredientsByRecipe, data.photoOf)),
        [data.loading, data.recipes, data.ingredientsByRecipe, data.photoOf],
    );
    const eatingNow = useMemo(() => eatingFrom(profiles, eatingParam), [profiles, eatingParam]);
    const suggestions = useSuggestions(householdId, { book: candidates, eating: eatingNow });
    const costs = useMemo(() => {
        const map = new Map<string, number>();
        for (const s of suggestions ?? []) if (s.candidate.source === 'book' && s.costPerServing !== null) map.set(s.candidate.id, s.costPerServing);
        return map;
    }, [suggestions]);

    // How each recipe sits with who's eating (diet_health_phase41; rules in health/)
    const fits = useMemo(() => {
        const map = new Map<string, RecipeFit>();
        if (!anyNeeds) return map;
        const eating = eatingFrom(profiles, eatingParam);
        for (const r of data.recipes) map.set(r.id, recipeFit(eating, data.ingredientsByRecipe.get(r.id) ?? [], perServing.get(r.id)));
        return map;
    }, [anyNeeds, profiles, eatingParam, data.recipes, data.ingredientsByRecipe, perServing]);

    function update(patch: Record<string, string>) {
        const next = new URLSearchParams(params);
        for (const [key, value] of Object.entries(patch)) {
            if (!value || value === 'all' || (key === 'sort' && value === 'az')) next.delete(key);
            else next.set(key, value);
        }
        setParams(next, { replace: true });
    }

    function toggleDiet(diet: Diet) {
        const next = diets.includes(diet) ? diets.filter((d) => d !== diet) : [...diets, diet];
        update({ diet: next.join(',') });
    }

    function clearFilters() {
        update({ q: '', status: '', cuisine: '', diet: '', time: '', course: '', fits: '', nutrition: '' });
    }

    const filtersOn = Boolean(
        query || status !== 'all' || cuisine || diets.length || timeFilter || course !== 'all' ||
            fitFilter !== 'all' || nutritionFilter || activeBook,
    );

    // Everything except the chapter, so the contents can show counts per chapter
    const filtered = useMemo(
        () =>
            data.recipes.filter((r) => {
                if (activeBook && r.book_id !== activeBook.id) return false;
                if (status !== 'all' && r.status !== status) return false;
                if (fitFilter !== 'all' && !FIT_OK[fitFilter].includes(fits.get(r.id) ?? 'fits')) return false;
                if (nutritionFilter) {
                    const n = perServing.get(r.id);
                    if (!n || !nutritionFilter.test(n)) return false;
                }
                if (cuisine && r.cuisine !== cuisine) return false;
                if (diets.some((d) => !r.diets.includes(d))) return false;
                if (timeFilter) {
                    const total = totalMinutes(r);
                    if (total === null || total > timeFilter.max) return false;
                }
                return matchesQuery(r, data.ingredientsByRecipe.get(r.id) ?? [], query);
            }),
        [activeBook, data.recipes, data.ingredientsByRecipe, status, cuisine, diets, timeFilter, query, fitFilter, fits, nutritionFilter, perServing],
    );

    const countsByCourse = useMemo(() => {
        const map = new Map<string, number>();
        for (const r of filtered) {
            const key = courseKey(r);
            map.set(key, (map.get(key) ?? 0) + 1);
        }
        return map;
    }, [filtered]);

    const visible = useMemo(
        () => sortRecipes(course === 'all' ? filtered : filtered.filter((r) => courseKey(r) === course), sort, costs),
        [filtered, course, sort, costs],
    );

    // Chapters keep the book's course order; numerals follow the full book, so they don't shift as you filter
    const chapters = useMemo(() => {
        const present = GROUP_ORDER.filter((key) => data.recipes.some((r) => courseKey(r) === key));
        return present.map((key, index) => ({
            key,
            numeral: ROMAN[index] ?? String(index + 1),
            label: groupLabel(key),
            items: visible.filter((r) => courseKey(r) === key),
        }));
    }, [data.recipes, visible]);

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

    const houseCount = data.recipes.filter((r) => r.status === 'house').length;
    const defaultNewStatus = status === 'house' && canManage ? 'house' : 'to_try';

    return (
        <Stack gap="lg">
            <header className="book-title">
                <p className="book-title__owner">The {householdName}</p>
                <h2 className="book-title__name">Recipe Book</h2>
                <span className="book-title__rule" aria-hidden="true" />
                <p className="book-title__count">
                    {data.recipes.length} recipe{data.recipes.length === 1 ? '' : 's'} · {houseCount} house ·{' '}
                    {data.recipes.length - houseCount} to try
                </p>
                <div className="book-title__actions">
                    <Button variant={creating ? 'ghost' : 'primary'} size="sm" onClick={() => setCreating((open) => !open)}>
                        {creating ? 'Close' : 'Add a recipe'}
                    </Button>
                    <Link to={`/h/${householdId}/kitchen/find`} className="btn btn--secondary btn--sm">
                        Find recipes
                    </Link>
                    <Link to={`/h/${householdId}/kitchen/now`} className="btn btn--secondary btn--sm">
                        What can I make?
                    </Link>
                </div>
            </header>

            <BookShelf
                householdId={householdId}
                books={books}
                activeId={activeBook?.id ?? null}
                onSelect={(bookId) => update({ book: bookId ?? '' })}
                onChanged={refreshBooks}
            />

            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            {creating && (
                <Card elevated className="book-sheet">
                    <RecipeForm
                        householdId={householdId}
                        defaultStatus={defaultNewStatus}
                        canHouse={canManage}
                        defaultBookId={activeBook?.id ?? null}
                        onSave={async (input, photo) => {
                            const id = await saveRecipe(input);
                            setCreating(false);
                            try {
                                await applyPhotoChange(householdId, id, photo);
                                setNotice({ tone: 'success', text: `Added ${input.title} to the book.` });
                            } catch (err) {
                                setNotice({
                                    tone: 'error',
                                    text: `Added ${input.title}, but the photo didn't save: ${err instanceof Error ? err.message : 'try again from the recipe.'}`,
                                });
                            }
                            await data.refresh();
                        }}
                        onCancel={() => setCreating(false)}
                    />
                </Card>
            )}

            {data.recipes.length === 0 ? (
                <Card className="book-sheet book-empty">
                    <p className="book-empty__line">The pages are blank.</p>
                    <p className="muted">Add your first recipe, or import one from a link.</p>
                </Card>
            ) : (
                <>
                    <BookFilters
                        query={query}
                        cuisine={cuisine}
                        timeKey={timeFilter?.key ?? ''}
                        nutritionKey={nutritionFilter?.key ?? ''}
                        sort={sort}
                        status={status}
                        diets={diets}
                        anyNeeds={anyNeeds}
                        profiles={profiles}
                        who={who}
                        fitFilter={fitFilter}
                        shown={visible.length}
                        total={data.recipes.length}
                        filtersOn={filtersOn}
                        onUpdate={update}
                        onToggleDiet={toggleDiet}
                        onClear={clearFilters}
                    />

                    {!filtersOn && course === 'all' && suggestions && suggestions.length > 0 && (
                        <section className="book-suggest" aria-labelledby="book-suggest-title">
                            <h3 className="section-title" id="book-suggest-title">
                                Suggested for us
                            </h3>
                            <p className="muted book-suggest__note">
                                Suits {anyNeeds && who.raw !== null ? 'who you are cooking for' : 'everyone'}, ranked by cost a serving, what's in the pantry, on sale or in the garden, and nutrition.
                            </p>
                            <SuggestionList householdId={householdId} suggestions={suggestions.slice(0, 4)} eating={who.raw} />
                        </section>
                    )}

                    <BookChapters
                        householdId={householdId}
                        chapters={chapters}
                        course={course}
                        countsByCourse={countsByCourse}
                        filteredCount={filtered.length}
                        shownCount={visible.length}
                        onCourse={(key) => update({ course: key })}
                        onClear={clearFilters}
                        data={data}
                        fits={fits}
                        perServing={perServing}
                        eating={who.raw}
                    />
                </>
            )}
        </Stack>
    );
}
