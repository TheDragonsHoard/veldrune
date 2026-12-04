import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, Input, Spinner, Stack } from '../../components/ui';
import { cn } from '../../lib/cn';
import { HouseholdShell } from '../households';
import { useAccess } from '../members';
import {
    CUISINES,
    CUISINE_LABELS,
    DIETS,
    DIET_LABELS,
    TIME_FILTERS,
    isCuisine,
    isDiet,
    type Diet,
} from './categories';
import { GROUP_ORDER, groupLabel } from './courses';
import { saveRecipe, totalMinutes, type Recipe } from './kitchenApi';
import { RecipeCard } from './RecipeCard';
import { RecipeForm } from './RecipeForm';
import { applyPhotoChange } from './recipePhotosApi';
import { courseKey, matchesQuery } from './recipeUtils';
import { useRecipes } from './useRecipes';
import { useProfiles } from '../health/healthApi';
import { recipeFit, type RecipeFit } from '../health/tailor';
import { eatingFrom, useEating } from '../health/useEating';
import { useAutoLookup, useNutritionData } from '../nutrition/nutritionApi';
import { recipeNutrition, type Nutrition } from '../nutrition/nutritionMath';
import { bookCandidates, useSuggestions } from '../suggest/suggestApi';
import { SuggestionList } from '../suggest/SuggestionList';

type StatusFilter = 'all' | 'to_try' | 'house';
type SortKey = 'az' | 'newest' | 'quickest' | 'value';
type FitFilter = 'all' | 'ok' | 'swaps';

const FIT_FILTERS: { key: FitFilter; label: string }[] = [
    { key: 'all', label: 'Every recipe' },
    { key: 'ok', label: 'Fits as written' },
    { key: 'swaps', label: 'Fits, or with swaps' },
];

const FIT_OK: Record<FitFilter, RecipeFit[]> = {
    all: ['fits', 'caution', 'swaps', 'conflict'],
    ok: ['fits', 'caution'],
    swaps: ['fits', 'caution', 'swaps'],
};

// Nutrition per serving (nutrition_phase43); recipes without a serving count are left out while one is on
const NUTRITION_FILTERS: { key: string; label: string; test: (n: Nutrition) => boolean }[] = [
    { key: 'under400', label: 'Under 400 calories', test: (n) => n.kcal < 400 },
    { key: 'under600', label: 'Under 600 calories', test: (n) => n.kcal < 600 },
    { key: 'protein', label: '20 g protein or more', test: (n) => n.protein >= 20 },
    { key: 'fiber', label: '5 g fiber or more', test: (n) => n.fiber >= 5 },
    { key: 'sodium', label: 'Under 600 mg sodium', test: (n) => n.sodium < 600 },
    { key: 'satfat', label: 'Under 5 g saturated fat', test: (n) => n.satFat < 5 },
];

const STATUS_TABS: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'Everything' },
    { key: 'house', label: 'House recipes' },
    { key: 'to_try', label: 'To try' },
];

const SORTS: { key: SortKey; label: string }[] = [
    { key: 'az', label: 'A to Z' },
    { key: 'newest', label: 'Newest first' },
    { key: 'quickest', label: 'Quickest first' },
    { key: 'value', label: 'Best value' },
];

const COURSE_KEYS: string[] = [...GROUP_ORDER];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

export function KitchenPage() {
    return (
        <HouseholdShell>
            {(household) => <RecipeBook householdId={household.id} householdName={household.name} />}
        </HouseholdShell>
    );
}

function sortRecipes(list: Recipe[], sort: SortKey, costs: Map<string, number>): Recipe[] {
    const sorted = [...list];
    if (sort === 'value') {
        // Cost a serving of what isn't in the pantry (suggest/); unknown costs go last
        sorted.sort((a, b) => (costs.get(a.id) ?? Infinity) - (costs.get(b.id) ?? Infinity) || a.title.localeCompare(b.title));
    } else if (sort === 'newest') {
        sorted.sort((a, b) => b.created_at.localeCompare(a.created_at));
    } else if (sort === 'quickest') {
        // Recipes without a time go last
        sorted.sort((a, b) => (totalMinutes(a) ?? Infinity) - (totalMinutes(b) ?? Infinity));
    } else {
        sorted.sort((a, b) => a.title.localeCompare(b.title));
    }
    return sorted;
}

function RecipeBook({ householdId, householdName }: { householdId: string; householdName: string }) {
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

    const filtersOn = Boolean(query || status !== 'all' || cuisine || diets.length || timeFilter || course !== 'all' || fitFilter !== 'all' || nutritionFilter);

    // Everything except the chapter, so the contents can show counts per chapter
    const filtered = useMemo(
        () =>
            data.recipes.filter((r) => {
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
        [data.recipes, data.ingredientsByRecipe, status, cuisine, diets, timeFilter, query, fitFilter, fits, nutritionFilter, perServing],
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

            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            {creating && (
                <Card elevated className="book-sheet">
                    <RecipeForm
                        householdId={householdId}
                        defaultStatus={defaultNewStatus}
                        canHouse={canManage}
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
                    <section className="book-filters" aria-label="Find a recipe">
                        <div className="book-filters__search">
                            <label className="sr-only" htmlFor="bookSearch">
                                Search the book
                            </label>
                            <Input
                                id="bookSearch"
                                type="search"
                                placeholder="Search by dish, ingredient, cuisine…"
                                value={query}
                                onChange={(e) => update({ q: e.target.value })}
                            />
                        </div>

                        <div className="book-filters__row">
                            <label className="book-filters__select">
                                <span>Cuisine</span>
                                <select
                                    className="input input--compact"
                                    value={cuisine}
                                    onChange={(e) => update({ cuisine: e.target.value })}
                                >
                                    <option value="">Any cuisine</option>
                                    {CUISINES.map((c) => (
                                        <option key={c} value={c}>
                                            {CUISINE_LABELS[c]}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className="book-filters__select">
                                <span>Time</span>
                                <select
                                    className="input input--compact"
                                    value={timeFilter?.key ?? ''}
                                    onChange={(e) => update({ time: e.target.value })}
                                >
                                    <option value="">Any time</option>
                                    {TIME_FILTERS.map((t) => (
                                        <option key={t.key} value={t.key}>
                                            {t.label}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className="book-filters__select">
                                <span>Nutrition</span>
                                <select
                                    className="input input--compact"
                                    value={nutritionFilter?.key ?? ''}
                                    onChange={(e) => update({ nutrition: e.target.value })}
                                >
                                    <option value="">Any, per serving</option>
                                    {NUTRITION_FILTERS.map((f) => (
                                        <option key={f.key} value={f.key}>
                                            {f.label}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className="book-filters__select">
                                <span>Order</span>
                                <select
                                    className="input input--compact"
                                    value={sort}
                                    onChange={(e) => update({ sort: e.target.value })}
                                >
                                    {SORTS.map((s) => (
                                        <option key={s.key} value={s.key}>
                                            {s.label}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            {anyNeeds && (
                                <>
                                    <label className="book-filters__select">
                                        <span>Cooking for</span>
                                        <select
                                            className="input input--compact"
                                            value={who.raw === null ? '' : who.eating.length === 1 ? who.eating[0].personId : 'some'}
                                            onChange={(e) => who.setIds(e.target.value ? [e.target.value] : null)}
                                        >
                                            <option value="">Everyone</option>
                                            {profiles.map((p) => (
                                                <option key={p.personId} value={p.personId}>
                                                    {p.isSelf ? 'Just me' : p.name}
                                                </option>
                                            ))}
                                            {who.raw !== null && who.eating.length !== 1 && (
                                                <option value="some" disabled>
                                                    {who.eating.length} people
                                                </option>
                                            )}
                                        </select>
                                    </label>
                                    <label className="book-filters__select">
                                        <span>Show</span>
                                        <select
                                            className="input input--compact"
                                            value={fitFilter}
                                            onChange={(e) => update({ fits: e.target.value })}
                                        >
                                            {FIT_FILTERS.map((f) => (
                                                <option key={f.key} value={f.key}>
                                                    {f.label}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                </>
                            )}

                            <div className="book-filters__status" role="group" aria-label="Recipe type">
                                {STATUS_TABS.map((tab) => (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        aria-pressed={status === tab.key}
                                        className={cn('book-toggle', status === tab.key && 'book-toggle--on')}
                                        onClick={() => update({ status: tab.key })}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="book-filters__diets" role="group" aria-label="Dietary">
                            {DIETS.map((diet) => {
                                const on = diets.includes(diet);
                                return (
                                    <button
                                        key={diet}
                                        type="button"
                                        aria-pressed={on}
                                        className={cn('diet-chip', on && 'diet-chip--on')}
                                        onClick={() => toggleDiet(diet)}
                                    >
                                        {DIET_LABELS[diet]}
                                    </button>
                                );
                            })}

                            <span className="book-filters__result" aria-live="polite">
                                {visible.length} of {data.recipes.length}
                                {filtersOn && (
                                    <button type="button" className="book-filters__clear" onClick={clearFilters}>
                                        Clear all
                                    </button>
                                )}
                            </span>
                        </div>
                    </section>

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

                    <div className="book-layout">
                        <nav className="book-contents" aria-label="Chapters">
                            <p className="book-contents__title">Contents</p>
                            <button
                                type="button"
                                className={cn('book-contents__item', course === 'all' && 'book-contents__item--active')}
                                aria-pressed={course === 'all'}
                                onClick={() => update({ course: 'all' })}
                            >
                                <span className="book-contents__label">The whole book</span>
                                <span className="book-contents__leader" aria-hidden="true" />
                                <span className="book-contents__count">{filtered.length}</span>
                            </button>
                            {chapters.map((chapter) => (
                                <button
                                    key={chapter.key}
                                    type="button"
                                    className={cn(
                                        'book-contents__item',
                                        course === chapter.key && 'book-contents__item--active',
                                    )}
                                    aria-pressed={course === chapter.key}
                                    disabled={(countsByCourse.get(chapter.key) ?? 0) === 0 && course !== chapter.key}
                                    onClick={() => update({ course: chapter.key })}
                                >
                                    <span className="book-contents__numeral">{chapter.numeral}</span>
                                    <span className="book-contents__label">{chapter.label}</span>
                                    <span className="book-contents__leader" aria-hidden="true" />
                                    <span className="book-contents__count">{countsByCourse.get(chapter.key) ?? 0}</span>
                                </button>
                            ))}
                        </nav>

                        <div className="book-pages">
                            {visible.length === 0 ? (
                                <div className="book-empty">
                                    <p className="book-empty__line">Nothing on these pages.</p>
                                    <p className="muted">
                                        No recipes match.{' '}
                                        <button type="button" className="book-filters__clear" onClick={clearFilters}>
                                            Clear the filters
                                        </button>
                                    </p>
                                </div>
                            ) : (
                                chapters
                                    .filter((chapter) => chapter.items.length > 0)
                                    .map((chapter) => (
                                        <section key={chapter.key} className="chapter" aria-label={chapter.label}>
                                            <header className="chapter__head">
                                                <span className="chapter__numeral">Chapter {chapter.numeral}</span>
                                                <h3 className="chapter__title">{chapter.label}</h3>
                                            </header>
                                            <div className="plate-grid">
                                                {chapter.items.map((recipe) => (
                                                    <RecipeCard
                                                        key={recipe.id}
                                                        householdId={householdId}
                                                        recipe={recipe}
                                                        photoUrl={data.photoOf(recipe)}
                                                        commentCount={data.commentCounts.get(recipe.id) ?? 0}
                                                        madeCount={data.madeCounts.get(recipe.id) ?? 0}
                                                        fit={fits.get(recipe.id)}
                                                        kcal={perServing.get(recipe.id)?.kcal}
                                                        eating={who.raw}
                                                    />
                                                ))}
                                            </div>
                                        </section>
                                    ))
                            )}
                        </div>
                    </div>
                </>
            )}
        </Stack>
    );
}
