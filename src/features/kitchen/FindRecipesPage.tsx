import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { BookmarkIcon, ExternalLinkIcon } from '../../components/icons';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, Input, Page, Select, Spinner, Stack, Tabs, type TabItem } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { queryClient } from '../../lib/queryClient';
import { useAsyncData } from '../../lib/useAsyncData';
import { HouseholdShell } from '../households';
import { useAccess } from '../members';
import {
    draftFromImport,
    importRecipeFromUrl,
    saveRecipe,
    type NewRecipe,
    type RecipeDraft,
} from './kitchenApi';
import {
    RECIPE_LIBRARY_ENABLED,
    draftFromLibrary,
    fetchLibraryMeal,
    searchLibrary,
    type LibraryMeal,
    type LibrarySearchBy,
} from './mealDbApi';
import { RecipeForm } from './RecipeForm';
import { applyPhotoChange, type PhotoChange } from './recipePhotosApi';
import { useRecipeRows } from './useRecipeRows';

type Tab = 'library' | 'web';

const FIND_TABS: TabItem<Tab>[] = [
    { key: 'library', label: 'Recipe library' },
    { key: 'web', label: 'From the web' },
];

export function FindRecipesPage() {
    return (
        <HouseholdShell>
            {(household) => <Finder householdId={household.id} />}
        </HouseholdShell>
    );
}

/** A found recipe being reviewed before it's saved, and where it came from. */
interface Review {
    draft: RecipeDraft;
    from: string;
    key: string;
}

function Finder({ householdId }: { householdId: string }) {
    const navigate = useNavigate();
    const access = useAccess(householdId);
    const canManage = access.can('manage_content');

    // The tab, the library search and a link being imported live in the address
    const [params, setParams] = useSearchParams();
    const tabs = RECIPE_LIBRARY_ENABLED ? FIND_TABS : FIND_TABS.filter((item) => item.key === 'web');
    const tab: Tab = !RECIPE_LIBRARY_ENABLED || params.get('tab') === 'web' ? 'web' : 'library';

    const [review, setReview] = useState<Review | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const reviewRef = useRef<HTMLDivElement>(null);

    // A suggested library recipe opens here for review (?library=<id>, from suggest/)
    const libraryId = params.get('library');
    const loadLinked = useCallback(() => fetchLibraryMeal(libraryId ?? ''), [libraryId]);
    const linked = useAsyncData(['library-meal', libraryId], loadLinked, undefined, {
        enabled: RECIPE_LIBRARY_ENABLED && Boolean(libraryId),
        staleTime: Infinity,
        refetchOnWindowFocus: false,
    });
    const [shownLinked, setShownLinked] = useState<string | null>(null);
    if (libraryId && linked.data && shownLinked !== libraryId) {
        setShownLinked(libraryId);
        setReview({ draft: draftFromLibrary(linked.data), from: 'the recipe library', key: `library:${libraryId}` });
    }

    // Titles already in the book, so library results can say so
    const book = useRecipeRows(householdId);
    const bookTitles = useMemo(
        () => (book.loading ? null : new Set(book.recipes.map((r) => r.title.trim().toLowerCase()))),
        [book.loading, book.recipes],
    );

    function update(patch: Record<string, string>) {
        const next = new URLSearchParams(params);
        for (const [key, value] of Object.entries(patch)) {
            if (value) next.set(key, value);
            else next.delete(key);
        }
        setParams(next, { replace: true });
    }

    function startReview(next: Review) {
        setNotice(null);
        setReview(next);
    }

    // Bring the review form into view when it opens
    useEffect(() => {
        if (review) reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, [review]);

    async function handleSave(input: NewRecipe, photo: PhotoChange) {
        const id = await saveRecipe(input);
        try {
            await applyPhotoChange(householdId, id, photo);
        } catch {
            // The recipe is saved; the photo can be added from the recipe page
        }
        // Drop the cached book so the recipe page loads it fresh, with the new recipe
        queryClient.removeQueries({ queryKey: ['recipes', householdId] });
        queryClient.removeQueries({ queryKey: ['recipe-rows', householdId] });
        navigate(`/h/${householdId}/kitchen/${id}`);
    }

    return (
        <Page
            eyebrow="Kitchen"
            title="Find recipes"
            purpose={
                RECIPE_LIBRARY_ENABLED
                    ? 'Search the recipe library, or bring one in from the web.'
                    : 'Bring in a recipe from the web.'
            }
        >
            <p>
                <Link to={`/h/${householdId}/kitchen?tab=book`} className="link">
                    Back to the recipe book
                </Link>
            </p>

            <Tabs
                label="Where to look"
                variant="book"
                items={tabs}
                value={tab}
                onChange={(key) => update({ tab: key === 'library' ? '' : 'web' })}
            >
                {notice && <Alert tone="info">{notice}</Alert>}
                {libraryId && linked.loading && !review && (
                    <div className="center">
                        <Spinner />
                    </div>
                )}
                {libraryId && linked.error && <Alert tone="error">{linked.error}</Alert>}

                {review && (
                    <div ref={reviewRef}>
                        <Card elevated className="book-sheet">
                            <Stack gap="md">
                                <header className="find-review__head">
                                    <h3 className="section-title">Review and save</h3>
                                    <p className="muted">
                                        From {review.from}. Check the course, cuisine and details, then save it to the book.
                                    </p>
                                </header>
                                <RecipeForm
                                    key={review.key}
                                    householdId={householdId}
                                    defaultStatus="to_try"
                                    canHouse={canManage}
                                    prefill={review.draft}
                                    hideImport
                                    onSave={handleSave}
                                    onCancel={() => setReview(null)}
                                />
                            </Stack>
                        </Card>
                    </div>
                )}

                {RECIPE_LIBRARY_ENABLED && tab === 'library' ? (
                    <LibraryTab
                        query={params.get('q') ?? ''}
                        by={params.get('by') === 'ingredient' ? 'ingredient' : 'name'}
                        bookTitles={bookTitles}
                        onSearch={(q, by) => update({ q, by: by === 'ingredient' ? 'ingredient' : '' })}
                        onReview={startReview}
                    />
                ) : (
                    <WebTab
                        importUrl={params.get('import') ?? ''}
                        onImport={(url) => update({ import: url })}
                        onReview={startReview}
                    />
                )}
            </Tabs>
        </Page>
    );
}

// ---------- Recipe library ----------

interface LibraryTabProps {
    query: string;
    by: LibrarySearchBy;
    bookTitles: Set<string> | null;
    onSearch: (query: string, by: LibrarySearchBy) => void;
    onReview: (review: Review) => void;
}

const LIBRARY_IDEAS = ['chicken', 'pasta', 'curry', 'soup', 'pie', 'salmon', 'tacos', 'cake'];

function LibraryTab({ query, by, bookTitles, onSearch, onReview }: LibraryTabProps) {
    const [text, setText] = useState(query);
    const [searchBy, setSearchBy] = useState<LibrarySearchBy>(by);
    const [opening, setOpening] = useState<string | null>(null);
    const [openError, setOpenError] = useState<string | null>(null);

    // Each result remembers which search it answers, so an older search can't show as the current one
    const load = useCallback(async () => {
        if (!query.trim()) return { key: '', meals: [] as LibraryMeal[] };
        return { key: `${by}:${query}`, meals: await searchLibrary(query, by) };
    }, [query, by]);
    const { data, error } = useAsyncData(['recipe-library', by, query], load, undefined, { staleTime: Infinity, refetchOnWindowFocus: false });
    const searching = Boolean(query.trim()) && data?.key !== `${by}:${query}` && !error;

    function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        onSearch(text.trim(), searchBy);
    }

    async function open(meal: LibraryMeal) {
        setOpening(meal.id);
        setOpenError(null);
        try {
            const full = await fetchLibraryMeal(meal.id);
            if (!full) throw new Error('That recipe is no longer in the library.');
            onReview({ draft: draftFromLibrary(full), from: 'the recipe library', key: `library:${meal.id}` });
        } catch (err) {
            setOpenError(getErrorMessage(err));
        } finally {
            setOpening(null);
        }
    }

    const meals = data && data.key === `${by}:${query}` ? data.meals : [];

    return (
        <section className="find-panel" aria-label="Recipe library">
            <form className="find-search" onSubmit={handleSubmit}>
                <label className="sr-only" htmlFor="librarySearch">
                    Search the recipe library
                </label>
                <Input
                    id="librarySearch"
                    className="find-search__query"
                    type="search"
                    placeholder={searchBy === 'name' ? 'A dish, like lasagna or pad thai' : 'An ingredient, like chicken breast'}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                />
                <Select
                    aria-label="Search by"
                    value={searchBy}
                    onChange={(e) => setSearchBy(e.target.value as LibrarySearchBy)}
                >
                    <option value="name">By dish</option>
                    <option value="ingredient">By ingredient</option>
                </Select>
                <Button type="submit" disabled={!text.trim()}>
                    Search
                </Button>
            </form>

            <p className="find-credit muted">
                Recipes from <a className="link" href="https://www.themealdb.com" target="_blank" rel="noopener noreferrer">TheMealDB</a>,
                a free community recipe library. Saving copies a recipe into your book, where you can change anything.
            </p>

            {(error || openError) && <Alert tone="error">{openError ?? error}</Alert>}

            {!query.trim() ? (
                <div className="find-ideas">
                    <span className="muted">Try</span>
                    {LIBRARY_IDEAS.map((idea) => (
                        <button
                            key={idea}
                            type="button"
                            className="diet-chip"
                            onClick={() => {
                                setText(idea);
                                setSearchBy('name');
                                onSearch(idea, 'name');
                            }}
                        >
                            {idea}
                        </button>
                    ))}
                </div>
            ) : searching ? (
                <div className="center">
                    <Spinner />
                </div>
            ) : meals.length === 0 ? (
                <p className="muted">
                    Nothing in the library for “{query}”. Try a simpler word, search by {by === 'name' ? 'ingredient' : 'dish'}, or
                    look on the web.
                </p>
            ) : (
                <>
                    <p className="muted find-count">
                        {meals.length} recipe{meals.length === 1 ? '' : 's'} for “{query}”
                    </p>
                    <div className="plate-grid">
                        {meals.map((meal) => {
                            const inBook = bookTitles?.has(meal.title.toLowerCase()) ?? false;
                            const kicker = [meal.category, meal.area].filter(Boolean).join(' · ');
                            return (
                                <article key={meal.id} className="plate plate--static">
                                    <div className="plate__image">
                                        <img src={`${meal.photoUrl}/medium`} alt="" loading="lazy" />
                                        {inBook && <span className="plate__seal">In your book</span>}
                                    </div>
                                    <div className="plate__body">
                                        {kicker && <span className="plate__kicker">{kicker}</span>}
                                        <span className="plate__title">{meal.title}</span>
                                        <span className="plate__footer">
                                            <Button
                                                size="sm"
                                                variant={inBook ? 'secondary' : 'primary'}
                                                loading={opening === meal.id}
                                                onClick={() => void open(meal)}
                                            >
                                                {inBook ? 'Save another copy' : 'Review and save'}
                                            </Button>
                                        </span>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </>
            )}
        </section>
    );
}

// ---------- From the web ----------

interface WebTabProps {
    importUrl: string;
    onImport: (url: string) => void;
    onReview: (review: Review) => void;
}

/** A bookmark that sends the page you're on to Veldrune's import. */
function bookmarkletFor(origin: string): string {
    return `javascript:(function(){location.href=${JSON.stringify(`${origin}/save-recipe?url=`)}+encodeURIComponent(location.href);})();`;
}

function WebTab({ importUrl, onImport, onReview }: WebTabProps) {
    const [searchText, setSearchText] = useState('');
    const [link, setLink] = useState(importUrl);
    const bookmarkRef = useRef<HTMLAnchorElement>(null);

    // React won't render a javascript: link, so the bookmark's address is set directly
    useEffect(() => {
        bookmarkRef.current?.setAttribute('href', bookmarkletFor(window.location.origin));
    }, []);

    // Importing is driven by ?import=, so the bookmark button and a refresh both work
    const load = useCallback(async () => {
        if (!importUrl) return null;
        try {
            return { url: importUrl, draft: draftFromImport(await importRecipeFromUrl(importUrl)), error: null };
        } catch (err) {
            return { url: importUrl, draft: null, error: getErrorMessage(err) };
        }
    }, [importUrl]);
    const { data: imported } = useAsyncData(['recipe-import', importUrl], load, undefined, { staleTime: Infinity, refetchOnWindowFocus: false });
    const importing = Boolean(importUrl) && imported?.url !== importUrl;

    // Open the review once an import finishes
    const reviewed = useRef<string | null>(null);
    useEffect(() => {
        if (imported?.draft && reviewed.current !== imported.url) {
            reviewed.current = imported.url;
            let host = imported.url;
            try {
                host = new URL(imported.url).hostname.replace(/^www\./, '');
            } catch {
                // Keep the full address
            }
            onReview({ draft: imported.draft, from: host, key: `web:${imported.url}` });
        }
    }, [imported, onReview]);

    function searchWeb(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const q = searchText.trim();
        if (!q) return;
        const terms = /\brecipe\b/i.test(q) ? q : `${q} recipe`;
        window.open(`https://www.google.com/search?q=${encodeURIComponent(terms)}`, '_blank', 'noopener');
    }

    function importLink(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const url = link.trim();
        if (url) onImport(url);
    }

    const importError = imported && imported.url === importUrl ? imported.error : null;
    const tip = 'On a phone, open the recipe in your browser, tap Share, then Copy, and paste the link below.';

    return (
        <section className="find-panel" aria-label="From the web">
            <div className="find-steps">
                <div className="find-step">
                    <span className="find-step__number">1</span>
                    <div className="find-step__body">
                        <h3 className="section-title">Search the web</h3>
                        <p className="muted">Opens your search in a new tab, so you can browse any recipe site.</p>
                        <form className="find-search" onSubmit={searchWeb}>
                            <label className="sr-only" htmlFor="webSearch">
                                Search the web for a recipe
                            </label>
                            <Input
                                id="webSearch"
                                className="find-search__query"
                                type="search"
                                placeholder="Smoked brisket, gluten-free brownies…"
                                value={searchText}
                                onChange={(e) => setSearchText(e.target.value)}
                            />
                            <Button type="submit" variant="secondary" disabled={!searchText.trim()}>
                                Search <ExternalLinkIcon />
                            </Button>
                        </form>
                    </div>
                </div>

                <div className="find-step">
                    <span className="find-step__number">2</span>
                    <div className="find-step__body">
                        <h3 className="section-title">Save it here</h3>
                        <p className="muted">
                            On a computer, drag this button to your browser&rsquo;s bookmarks bar once. Then, on any
                            recipe page, click it to bring that recipe straight into Veldrune.
                        </p>
                        <a
                            ref={bookmarkRef}
                            className="bookmarklet"
                            onClick={(e) => e.preventDefault()}
                            title="Drag me to your bookmarks bar"
                        >
                            <BookmarkIcon /> Save to Veldrune
                        </a>
                        <p className="muted find-tip">{tip}</p>
                    </div>
                </div>

                <div className="find-step">
                    <span className="find-step__number">3</span>
                    <div className="find-step__body">
                        <h3 className="section-title">Or paste a link</h3>
                        <form className="find-search" onSubmit={importLink}>
                            <label className="sr-only" htmlFor="importLink">
                                Recipe link
                            </label>
                            <Input
                                id="importLink"
                                className="find-search__query"
                                type="url"
                                placeholder="https://"
                                value={link}
                                onChange={(e) => setLink(e.target.value)}
                            />
                            <Button type="submit" loading={importing} disabled={!link.trim()}>
                                Bring it in
                            </Button>
                        </form>
                        {importing && <p className="muted">Reading {importUrl}…</p>}
                        {importError && <Alert tone="error">{importError}</Alert>}
                    </div>
                </div>
            </div>
        </section>
    );
}
