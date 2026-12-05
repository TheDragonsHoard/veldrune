import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Card, Stack } from '../../components/ui';
import type { PantryItem } from '../kitchen/kitchenApi';
import { CookDialog } from '../kitchen/CookDialog';
import { LowAfterCooking } from '../kitchen/LowAfterCooking';
import { MealDialog } from './MealDialog';
import { MEAL_LABELS, MEALS, plannedFor, toIso, weekDays, weekStart } from './mealMath';
import { useMeals } from './mealsApi';
import { DinnerIdeas } from '../suggest/DinnerIdeas';

/**
 * The Kitchen overview's "Suggested meals" (owner, Dec 2, 2026; on the Kitchen
 * tab's overview Dec 4, 2026): what's planned today, dinner included, with "We
 * made this" on recipes so the pantry keeps up. With no dinner planned, one tap
 * plans it, and the best dinner ideas show (suggest/: suiting everyone, cheap,
 * from the pantry, healthy).
 *
 * Reads the same week as the Kitchen tab's meals section
 * (['meals', id, sunday, saturday]), so the two share one cached copy.
 */
export function TodayMealsTile({ householdId }: { householdId: string }) {
    const today = toIso(new Date());
    const week = weekDays(weekStart(today));
    const { meals, loading, error } = useMeals(householdId, week[0], week[6]);
    const [notice, setNotice] = useState<string | null>(null);
    const [low, setLow] = useState<{ recipeTitle: string; items: PantryItem[] } | null>(null);

    const todays = MEALS.flatMap((meal) => plannedFor(meals, today, meal).map((item) => ({ meal, item })));
    const hasDinner = todays.some((t) => t.meal === 'dinner');
    const recent = useMemo(() => new Set(meals.flatMap((m) => (m.recipe_id ? [m.recipe_id] : []))), [meals]);

    return (
        <Card elevated>
            <Stack gap="sm">
                <p className="eyebrow">Kitchen</p>
                <h3>Suggested meals</h3>

                {error ? (
                    <p className="muted">Meals couldn't be loaded.</p>
                ) : loading ? (
                    <p className="muted">Loading…</p>
                ) : todays.length === 0 ? (
                    <p className="muted">Nothing planned for today yet.</p>
                ) : (
                    <ul className="list-reset today-meals">
                        {todays.map(({ meal, item }) => (
                            <li key={item.id} className="today-meal">
                                <span className="today-meal__meal">{MEAL_LABELS[meal]}</span>
                                <span className="today-meal__text">
                                    {item.recipe_id ? (
                                        <Link to={`/h/${householdId}/kitchen/${item.recipe_id}`} className="today-meal__title link">
                                            {item.title}
                                        </Link>
                                    ) : (
                                        <span className="today-meal__title">{item.title}</span>
                                    )}
                                    {item.notes && <span className="muted today-meal__notes">{item.notes}</span>}
                                </span>
                                {item.recipe_id && (
                                    <CookDialog
                                        householdId={householdId}
                                        recipeId={item.recipe_id}
                                        recipeTitle={item.title}
                                        onCooked={(result) => {
                                            setNotice(result.message);
                                            setLow(result.low.length ? { recipeTitle: item.title, items: result.low } : null);
                                        }}
                                    />
                                )}
                            </li>
                        ))}
                    </ul>
                )}

                {notice && <Alert tone="success">{notice}</Alert>}
                {low && (
                    <LowAfterCooking
                        householdId={householdId}
                        recipeTitle={low.recipeTitle}
                        items={low.items}
                        storeId={null}
                        onDone={(message) => {
                            setLow(null);
                            if (message) setNotice(message);
                        }}
                    />
                )}

                {!loading && !error && !hasDinner && <DinnerIdeas householdId={householdId} day={today} recent={recent} />}

                <div className="today-meals__footer">
                    {!loading && !error && !hasDinner && (
                        <MealDialog householdId={householdId} day={today} meal="dinner" addLabel="Plan dinner" />
                    )}
                    <Link to={`/h/${householdId}/kitchen?tab=meals`} className="link">
                        Plan the week →
                    </Link>
                </div>
            </Stack>
        </Card>
    );
}
