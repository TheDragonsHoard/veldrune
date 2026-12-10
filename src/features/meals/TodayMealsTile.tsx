import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Row, RowList } from '../../components/ui';
import type { PantryItem } from '../kitchen/kitchenApi';
import { CookDialog } from '../kitchen/CookDialog';
import { LowAfterCooking } from '../kitchen/LowAfterCooking';
import { MealDialog } from './MealDialog';
import { MEAL_LABELS, MEALS, plannedFor, toIso, weekDays, weekStart, type Meal } from './mealMath';
import { useMeals } from './mealsApi';
import { DinnerIdeas } from '../suggest/DinnerIdeas';
import { LogFoodDialog } from '../health/food/LogFoodDialog';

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
    // Which planned meal is being logged to the food journal, if any
    const [logging, setLogging] = useState<{ id: string; meal: Meal } | null>(null);

    const todays = MEALS.flatMap((meal) => plannedFor(meals, today, meal).map((item) => ({ meal, item })));
    const hasDinner = todays.some((t) => t.meal === 'dinner');
    const recent = useMemo(() => new Set(meals.flatMap((m) => (m.recipe_id ? [m.recipe_id] : []))), [meals]);

    return (
        <div className="meals-today">
            {error ? (
                <p className="empty-line">Meals couldn't be loaded.</p>
            ) : loading ? (
                <p className="empty-line">Loading…</p>
            ) : todays.length === 0 ? (
                <p className="empty-line">Nothing planned for today yet.</p>
            ) : (
                <RowList label="Today's meals">
                    {todays.map(({ meal, item }) => (
                        <Row
                            key={item.id}
                            title={
                                item.recipe_id ? (
                                    <Link to={`/h/${householdId}/kitchen/${item.recipe_id}`} className="link">
                                        {item.title}
                                    </Link>
                                ) : (
                                    item.title
                                )
                            }
                            meta={[MEAL_LABELS[meal], item.notes].filter(Boolean).join(' · ')}
                            actions={
                                <>
                                    <Button variant="ghost" size="sm" onClick={() => setLogging({ id: item.id, meal })}>
                                        Log food
                                    </Button>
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
                                </>
                            }
                        />
                    ))}
                </RowList>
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

            <div className="meals-today__footer">
                {!loading && !error && !hasDinner && (
                    <MealDialog householdId={householdId} day={today} meal="dinner" addLabel="Plan dinner" />
                )}
                <Link to={`/h/${householdId}/kitchen?tab=meals`} className="link">
                    Plan the week →
                </Link>
            </div>

            <LogFoodDialog
                open={logging !== null}
                onOpenChange={(open) => {
                    if (!open) setLogging(null);
                }}
                householdId={householdId}
                day={today}
                meal={logging?.meal}
                initialPlannedId={logging?.id}
            />
        </div>
    );
}
