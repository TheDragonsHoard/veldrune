import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Spinner, Stat, StatStrip } from '../../../components/ui';
import { localDay } from '../../../lib/dates';
import {
    formatValue,
    groupByMeal,
    longDayLabel,
    totalEntries,
    MEAL_LABELS,
    type MealKey,
} from './foodMath';
import { useFoodDay } from './foodApi';
import { LogFoodDialog } from './LogFoodDialog';
import { HiddenTargetsNote } from './TargetsDialog';
import { useHealthSettings } from '../healthSettingsApi';
import { showTargets } from '../safety';

/**
 * Health > Today: the day as far as it has gone (health_nutrition_journal_phase79).
 *
 * What has been eaten so far, and one button to add to it. A workout card joins
 * this section with part 3; until then nothing here pretends to be a week.
 */
export function TodaySection({ householdId }: { householdId: string }) {
    const [params, setParams] = useSearchParams();
    const today = localDay(new Date());
    const { entries, loading, error } = useFoodDay(today);
    const { settings, loading: settingsLoading } = useHealthSettings();
    const [logOpen, setLogOpen] = useState(false);
    const [meal, setMeal] = useState<MealKey>('breakfast');

    const totals = totalEntries(entries);
    const groups = groupByMeal(entries).filter((group) => group.entries.length > 0);
    const targetsAllowed = showTargets(settings) && !settingsLoading;

    function openFoodDay() {
        const next = new URLSearchParams(params);
        next.set('tab', 'food');
        setParams(next, { replace: true });
    }

    function openLog(next: MealKey) {
        setMeal(next);
        setLogOpen(true);
    }

    return (
        <section className="food-section" aria-labelledby="today-title">
            <div className="food-head">
                <div>
                    <h2 id="today-title" className="food-head__title">
                        {longDayLabel(today)}
                    </h2>
                    <p className="muted food-head__sub">What you’ve eaten so far. Only you can see it.</p>
                </div>
                <div className="food-head__actions">
                    <Button variant="secondary" onClick={openFoodDay}>
                        The whole day
                    </Button>
                    <Button onClick={() => openLog('breakfast')}>Log food</Button>
                </div>
            </div>

            {error && <Alert tone="error">{error}</Alert>}

            {targetsAllowed ? (
                <StatStrip className="food-today__stats">
                    <Stat label="Calories" value={formatValue('kcal', totals.totals.kcal)} hint={settings?.targets.calories ? `of ${formatValue('kcal', settings.targets.calories)}` : 'no target set'} />
                    <Stat label="Protein" value={formatValue('protein', totals.totals.protein)} hint={settings?.targets.proteinG ? `of ${formatValue('protein', settings.targets.proteinG)}` : 'no target set'} />
                    <Stat label="Carbs" value={formatValue('carbs', totals.totals.carbs)} hint={settings?.targets.carbsG ? `of ${formatValue('carbs', settings.targets.carbsG)}` : 'no target set'} />
                    <Stat label="Fat" value={formatValue('fat', totals.totals.fat)} hint={settings?.targets.fatG ? `of ${formatValue('fat', settings.targets.fatG)}` : 'no target set'} />
                </StatStrip>
            ) : (
                settings && <HiddenTargetsNote />
            )}

            {loading && entries.length === 0 ? (
                <Spinner />
            ) : groups.length === 0 ? (
                <div className="food-empty">
                    <p className="food-empty__title">Nothing logged yet today.</p>
                    <p className="muted">Start with breakfast, or whatever came first.</p>
                    <Button onClick={() => openLog('breakfast')}>Log food</Button>
                </div>
            ) : (
                <ul className="food-today list-reset">
                    {groups.map((group) => (
                        <li key={group.meal} className="food-today__meal">
                            <p className="food-today__label">{MEAL_LABELS[group.meal]}</p>
                            <p className="food-today__items">
                                {group.entries.map((entry) => entry.description).join(', ')}
                            </p>
                            <p className="muted food-today__kcal">{formatValue('kcal', group.totals.totals.kcal)}</p>
                        </li>
                    ))}
                </ul>
            )}

            <div className="food-today__actions">
                <Button variant="ghost" size="sm" onClick={() => openLog('lunch')}>
                    Log lunch
                </Button>
                <Button variant="ghost" size="sm" onClick={() => openLog('dinner')}>
                    Log dinner
                </Button>
                <Button variant="ghost" size="sm" onClick={() => openLog('snack')}>
                    Log a snack
                </Button>
            </div>

            <LogFoodDialog open={logOpen} onOpenChange={setLogOpen} householdId={householdId} day={today} meal={meal} />
        </section>
    );
}
