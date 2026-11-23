import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, FormField, Input, Spinner, Stack } from '../../components/ui';
import { cn } from '../../lib/cn';
import { HouseholdShell } from '../households';
import { useAccess } from '../members';
import { GROUP_ORDER, groupLabel } from './courses';
import { RecipeCard } from './RecipeCard';
import { RecipeForm } from './RecipeForm';
import { saveRecipe } from './kitchenApi';
import { courseKey, matchesQuery } from './recipeUtils';
import { useRecipes } from './useRecipes';

type StatusFilter = 'all' | 'to_try' | 'house';

const STATUS_TABS: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'to_try', label: 'To try' },
    { key: 'house', label: 'House recipes' },
];

const COURSE_KEYS: string[] = [...GROUP_ORDER];

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

export function KitchenPage() {
    return (
        <HouseholdShell>
            {(household) => <RecipeBook householdId={household.id} />}
        </HouseholdShell>
    );
}

function RecipeBook({ householdId }: { householdId: string }) {
    const access = useAccess(householdId);
    const data = useRecipes(householdId);
    const canManage = access.can('manage_content');

    // Search and filters live in the address, so refreshing keeps the same view
    const [params, setParams] = useSearchParams();
    const [creating, setCreating] = useState(false);
    const [notice, setNotice] = useState<Notice | null>(null);

    const query = params.get('q') ?? '';
    const rawStatus = params.get('status');
    const status: StatusFilter =
        rawStatus === 'to_try' || rawStatus === 'house' ? rawStatus : 'all';
    const rawCourse = params.get('course');
    const course = rawCourse && COURSE_KEYS.includes(rawCourse) ? rawCourse : 'all';

    function update(patch: Record<string, string>) {
        const next = new URLSearchParams(params);
        for (const [key, value] of Object.entries(patch)) {
            if (!value || value === 'all') next.delete(key);
            else next.set(key, value);
        }
        setParams(next, { replace: true });
    }

    const byStatus = useMemo(
        () => data.recipes.filter((r) => status === 'all' || r.status === status),
        [data.recipes, status],
    );

    const searched = useMemo(
        () =>
            byStatus.filter((r) =>
                matchesQuery(r, data.ingredientsByRecipe.get(r.id) ?? [], query),
            ),
        [byStatus, data.ingredientsByRecipe, query],
    );

    // Counts for the course index, based on what the search and status allow
    const countsByCourse = useMemo(() => {
        const map = new Map<string, number>();
        for (const r of searched) {
            const key = courseKey(r);
            map.set(key, (map.get(key) ?? 0) + 1);
        }
        return map;
    }, [searched]);

    const visible = course === 'all' ? searched : searched.filter((r) => courseKey(r) === course);

    const sections = useMemo(
        () =>
            GROUP_ORDER.map((key) => ({
                key,
                label: groupLabel(key),
                items: visible.filter((r) => courseKey(r) === key),
            })).filter((section) => section.items.length > 0),
        [visible],
    );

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
    const toTryCount = data.recipes.length - houseCount;
    const defaultNewStatus = status === 'house' && canManage ? 'house' : 'to_try';

    return (
        <Stack gap="lg">
            <header className="book-head">
                <div className="page-heading">
                    <p className="eyebrow">Kitchen</p>
                    <h2>Recipe book</h2>
                    <p className="muted">
                        {data.recipes.length} recipe{data.recipes.length === 1 ? '' : 's'} · {houseCount} house ·{' '}
                        {toTryCount} to try
                    </p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => setCreating((open) => !open)}>
                    {creating ? 'Close' : 'New recipe'}
                </Button>
            </header>

            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            {creating && (
                <Card elevated>
                    <RecipeForm
                        householdId={householdId}
                        defaultStatus={defaultNewStatus}
                        canHouse={canManage}
                        onSave={async (input) => {
                            await saveRecipe(input);
                            setCreating(false);
                            setNotice({ tone: 'success', text: `Added ${input.title} to the book.` });
                            await data.refresh();
                        }}
                        onCancel={() => setCreating(false)}
                    />
                </Card>
            )}

            <div className="book-toolbar">
                <div className="book-search">
                    <FormField label="Search the book" htmlFor="bookSearch">
                        <Input
                            id="bookSearch"
                            type="search"
                            placeholder="Title, ingredient, or course"
                            value={query}
                            onChange={(e) => update({ q: e.target.value })}
                        />
                    </FormField>
                </div>

                <div className="tabs" role="tablist" aria-label="Recipe status">
                    {STATUS_TABS.map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            role="tab"
                            aria-selected={status === tab.key}
                            className={cn('tabs__tab', status === tab.key && 'tabs__tab--active')}
                            onClick={() => update({ status: tab.key })}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {data.recipes.length === 0 ? (
                <Card>
                    <p className="muted">
                        The book is empty. Add your first recipe, or import one from a link.
                    </p>
                </Card>
            ) : (
                <div className="book-layout">
                    <nav className="book-index" aria-label="Courses">
                        <button
                            type="button"
                            className={cn('book-index__item', course === 'all' && 'book-index__item--active')}
                            onClick={() => update({ course: 'all' })}
                        >
                            <span>All courses</span>
                            <span className="muted">{searched.length}</span>
                        </button>

                        {GROUP_ORDER.filter((key) => (countsByCourse.get(key) ?? 0) > 0).map((key) => (
                            <button
                                key={key}
                                type="button"
                                className={cn('book-index__item', course === key && 'book-index__item--active')}
                                onClick={() => update({ course: key })}
                            >
                                <span>{groupLabel(key)}</span>
                                <span className="muted">{countsByCourse.get(key)}</span>
                            </button>
                        ))}
                    </nav>

                    <div className="book-main">
                        {visible.length === 0 ? (
                            <p className="muted">No recipes match. Clear the search or the filters.</p>
                        ) : (
                            sections.map((section) => (
                                <section key={section.key} className="book-section" aria-label={section.label}>
                                    <header className="course-group__header">
                                        <h3 className="course-group__label">{section.label}</h3>
                                        <span className="muted course-group__count">
                      {section.items.length} recipe{section.items.length === 1 ? '' : 's'}
                    </span>
                                    </header>

                                    <div className="book-grid">
                                        {section.items.map((recipe) => (
                                            <RecipeCard
                                                key={recipe.id}
                                                householdId={householdId}
                                                recipe={recipe}
                                                ingredients={data.ingredientsByRecipe.get(recipe.id) ?? []}
                                            />
                                        ))}
                                    </div>
                                </section>
                            ))
                        )}
                    </div>
                </div>
            )}
        </Stack>
    );
}
