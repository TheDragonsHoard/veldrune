import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Select, Spinner, Stat, StatStrip, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { localDay } from '../../../lib/dates';
import {
    dayLabel,
    describeAmount,
    formatValue,
    groupByMeal,
    longDayLabel,
    MEAL_LABELS,
    shiftDay,
    targetPercent,
    totalEntries,
    weekStart,
    type MealKey,
} from './foodMath';
import { deleteEntry, updateEntry, useFoodDay, useFoodWeek, type LoggedEntry } from './foodApi';
import { DayTotals } from './DayTotals';
import { LogFoodDialog } from './LogFoodDialog';
import { HiddenTargetsNote, TargetsDialog } from './TargetsDialog';
import { FoodSuggestions } from './FoodSuggestions';
import { WeekView } from './WeekView';
import { useHealthSettings, type HealthTargets } from '../healthSettingsApi';
import { showTargets } from '../safety';
import { CustomFoodDialog } from './CustomFoodDialog';
import { CustomRecipeDialog } from './CustomRecipeDialog';

/**
 * Health > Food: the journal (health_nutrition_journal_phase79).
 *
 * The day as it happened, meal by meal, with the day's totals underneath and a
 * week to look back over. ?day= keeps the day across a refresh and ?view=week
 * opens the week, so the URL always says what is on screen.
 *
 * What it deliberately doesn't do: score the day, grade a food, or compare the
 * total to a budget unless the person set a target and has not hidden it.
 */
export function FoodSection({ householdId }: { householdId: string }) {
    const [params, setParams] = useSearchParams();
    const today = localDay(new Date());
    const day = params.get('day') ?? today;
    const week = params.get('view') === 'week';

    const [logMeal, setLogMeal] = useState<MealKey>('breakfast');
    const [logOpen, setLogOpen] = useState(false);

    const { settings } = useHealthSettings();
    const targets = settings?.targets;
    const showTargetsNow = showTargets(settings);

    function setDay(next: string) {
        const copy = new URLSearchParams(params);
        if (next === today) copy.delete('day');
        else copy.set('day', next);
        setParams(copy, { replace: true });
    }

    function setWeek(next: boolean) {
        const copy = new URLSearchParams(params);
        if (next) copy.set('view', 'week');
        else copy.delete('view');
        setParams(copy, { replace: true });
    }

    function openLog(meal: MealKey) {
        setLogMeal(meal);
        setLogOpen(true);
    }

    return (
        <section className="food-section" aria-labelledby="food-title">
            <div className="food-head">
                <div>
                    <h2 id="food-title" className="food-head__title">
                        {week ? 'This week' : day === today ? 'Today' : longDayLabel(day)}
                    </h2>
                    <p className="muted food-head__sub">
                        What you ate, kept as a record. Nothing here is shared with the household.
                    </p>
                </div>
                <div className="food-head__actions">
                    <TargetsDialog trigger={<Button variant="ghost">Targets</Button>} />
                    <Button onClick={() => openLog('breakfast')}>Log food</Button>
                </div>
            </div>

            <div className="food-daynav">
                <Button variant="secondary" size="sm" onClick={() => setDay(shiftDay(day, -1))}>
                    Previous day
                </Button>
                <FormField label="Day" htmlFor="foodDay">
                    <Input id="foodDay" type="date" value={day} max={today} onChange={(event) => setDay(event.target.value)} />
                </FormField>
                <Button variant="secondary" size="sm" onClick={() => setDay(shiftDay(day, 1))} disabled={day >= today}>
                    Next day
                </Button>
                <Button
                    variant={week ? 'primary' : 'secondary'}
                    size="sm"
                    aria-pressed={week}
                    onClick={() => setWeek(!week)}
                >
                    Week
                </Button>
                {day !== today && (
                    <Button variant="ghost" size="sm" onClick={() => setDay(today)}>
                        Back to today
                    </Button>
                )}
            </div>

            {week ? (
                <FoodWeek start={weekStart(day)} onOpenDay={(next) => { setWeek(false); setDay(next); }} />
            ) : (
                <FoodDay
                    day={day}
                    today={today}
                    showTargets={showTargetsNow}
                    targets={targets}
                    onOpenMeal={openLog}
                />
            )}

            <div className="food-tools">
                <CustomFoodDialog trigger={<Button variant="ghost" size="sm">Add a food of my own</Button>} />
                <CustomRecipeDialog trigger={<Button variant="ghost" size="sm">Add a recipe of my own</Button>} />
            </div>

            <LogFoodDialog open={logOpen} onOpenChange={setLogOpen} householdId={householdId} day={day} meal={logMeal} />
            <p className="muted food-credit">
                Food data from USDA FoodData Central (U.S. Department of Agriculture, Agricultural Research Service), which is public domain (CC0). Values are general figures, not a measurement of
                what you ate.
            </p>
        </section>
    );
}

function FoodDay({
    day,
    today,
    showTargets: targetsAllowed,
    targets,
    onOpenMeal,
}: {
    day: string;
    today: string;
    showTargets: boolean;
    targets: HealthTargets | undefined;
    onOpenMeal: (meal: MealKey) => void;
}) {
    const { entries, loading, error } = useFoodDay(day);
    const groups = groupByMeal(entries);
    const dayTotals = totalEntries(entries);

    return (
        <div className="food-day">
            {error && <Alert tone="error">{error}</Alert>}
            {loading && entries.length === 0 && <Spinner />}

            {entries.length === 0 && !loading ? (
                <div className="food-empty">
                    <p className="food-empty__title">Nothing logged {day === today ? 'yet today' : `on ${dayLabel(day)}`}.</p>
                    <p className="muted">Log the first thing you ate, or add a food or recipe of your own to log it faster next time.</p>
                    <Button onClick={() => onOpenMeal('breakfast')}>Log food</Button>
                </div>
            ) : (
                <>
                    {targetsAllowed && (
                        <StatStrip>
                            <Stat
                                label="Calories"
                                value={formatValue('kcal', dayTotals.totals.kcal)}
                                hint={targets?.calories ? `of ${formatValue('kcal', targets.calories)}` : 'no target set'}
                            />
                            <Stat
                                label="Protein"
                                value={formatValue('protein', dayTotals.totals.protein)}
                                hint={targets?.proteinG ? `of ${formatValue('protein', targets.proteinG)}` : 'no target set'}
                            />
                            <Stat
                                label="Carbs"
                                value={formatValue('carbs', dayTotals.totals.carbs)}
                                hint={targets?.carbsG ? `of ${formatValue('carbs', targets.carbsG)}` : 'no target set'}
                            />
                            <Stat
                                label="Fat"
                                value={formatValue('fat', dayTotals.totals.fat)}
                                hint={targets?.fatG ? `of ${formatValue('fat', targets.fatG)}` : 'no target set'}
                            />
                        </StatStrip>
                    )}

                    <div className="food-meals">
                        {groups.map((group) =>
                            group.entries.length === 0 && group.meal === 'other' ? null : (
                                <div key={group.meal} className="food-meal">
                                    <div className="food-meal__head">
                                        <h3 className="food-meal__title">{group.label}</h3>
                                        <span className="muted food-meal__totals">
                                            {group.entries.length > 0 ? formatValue('kcal', group.totals.totals.kcal) : 'nothing yet'}
                                        </span>
                                        <Button variant="ghost" size="sm" onClick={() => onOpenMeal(group.meal)}>
                                            Add to {group.label.toLowerCase()}
                                        </Button>
                                    </div>
                                    {group.entries.length > 0 && (
                                        <ul className="food-entries list-reset">
                                            {group.entries.map((entry) => (
                                                <EntryRow key={entry.id} entry={entry} />
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            ),
                        )}
                    </div>

                    <DayTotals entries={entries} caption={`${longDayLabel(day)}, added up`} />

                    <FoodSuggestions />

                    {targetsAllowed && targets?.calories ? (
                        <TargetBars totals={dayTotals.totals} targets={targets} />
                    ) : !targetsAllowed ? (
                        <HiddenTargetsNote />
                    ) : null}
                </>
            )}
        </div>
    );
}

function FoodWeek({ start, onOpenDay }: { start: string; onOpenDay: (day: string) => void }) {
    const { days, loading, error } = useFoodWeek(start);
    return (
        <>
            {error && <Alert tone="error">{error}</Alert>}
            {loading && days.size === 0 && <Spinner />}
            <WeekView start={start} days={days} onOpenDay={onOpenDay} />
        </>
    );
}

/** Reads a nutrient against the target, as a quiet fill. */
function TargetBars({
    totals,
    targets,
}: {
    totals: ReturnType<typeof totalEntries>['totals'];
    targets: { calories: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null };
}) {
    const rows = [
        { key: 'kcal' as const, label: 'Calories', value: totals.kcal, target: targets.calories },
        { key: 'protein' as const, label: 'Protein', value: totals.protein, target: targets.proteinG },
        { key: 'carbs' as const, label: 'Carbs', value: totals.carbs, target: targets.carbsG },
        { key: 'fat' as const, label: 'Fat', value: totals.fat, target: targets.fatG },
    ].filter((row) => (row.target ?? 0) > 0);

    if (rows.length === 0) return null;

    return (
        <div className="food-targets" role="group" aria-label="Today against your targets">
            {rows.map((row) => {
                const percent = targetPercent(row.value, row.target) ?? 0;
                return (
                    <div key={row.key} className="food-target">
                        <div className="food-target__line">
                            <span>{row.label}</span>
                            <span className="muted">
                                {Math.min(percent, 999)}% of {formatValue(row.key, row.target)}
                            </span>
                        </div>
                        <div
                            className="food-target__bar"
                            role="img"
                            aria-label={`${row.label}: ${Math.min(percent, 999)} per cent of your target`}
                        >
                            <span style={{ width: `${Math.min(percent, 100)}%` }} />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function EntryRow({ entry }: { entry: LoggedEntry }) {
    const confirm = useConfirm();
    const [editing, setEditing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function remove() {
        if (!(await confirm(`Delete ${entry.description}? It comes off your food log; nothing else changes.`))) return;
        setBusy(true);
        try {
            await deleteEntry(entry.id);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <li className="food-entry">
            <div className="food-entry__body">
                <p className="food-entry__name">{entry.description}</p>
                <p className="muted food-entry__meta">
                    {describeAmount(entry.amount, entry.unit)} · {formatValue('kcal', entry.values.kcal)} ·{' '}
                    {formatValue('protein', entry.values.protein)} protein
                    {entry.brand ? ` · ${entry.brand}` : ''}
                </p>
                {error && <Alert tone="error">{error}</Alert>}
            </div>
            <div className="food-entry__actions">
                <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                    Edit
                </Button>
                <Button variant="ghost" size="sm" loading={busy} onClick={() => void remove()}>
                    Delete
                </Button>
            </div>
            {editing && <EntryDialog entry={entry} onClose={() => setEditing(false)} />}
        </li>
    );
}

/** Changing how much was eaten, or which meal it belonged to. */
function EntryDialog({ entry, onClose }: { entry: LoggedEntry; onClose: () => void }) {
    const [amount, setAmount] = useState(String(entry.amount));
    const [unit, setUnit] = useState(entry.unit);
    const [meal, setMeal] = useState<MealKey>(entry.meal);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function save() {
        const parsed = Number(amount);
        if (!(parsed > 0)) return setError('How much was it?');
        setBusy(true);
        setError(null);
        try {
            await updateEntry(entry.id, { amount: parsed, unit, meal });
            onClose();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <div className="food-entry__editor">
            <div className="food-manual-grid">
                <FormField label="How much" htmlFor={`amount-${entry.id}`}>
                    <Input
                        id={`amount-${entry.id}`}
                        type="number"
                        min="0.1"
                        step="0.1"
                        inputMode="decimal"
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                    />
                </FormField>
                <FormField label="Unit" htmlFor={`unit-${entry.id}`}>
                    <Input id={`unit-${entry.id}`} value={unit} onChange={(event) => setUnit(event.target.value)} maxLength={40} />
                </FormField>
                <FormField label="Which meal" htmlFor={`meal-${entry.id}`}>
                    <Select
                        id={`meal-${entry.id}`}
                        value={meal}
                        onChange={(event) => setMeal(event.target.value as MealKey)}
                    >
                        {Object.entries(MEAL_LABELS).map(([key, label]) => (
                            <option key={key} value={key}>
                                {label}
                            </option>
                        ))}
                    </Select>
                </FormField>
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            <div className="dialog__actions">
                <Button variant="ghost" size="sm" onClick={onClose}>
                    Cancel
                </Button>
                <Button size="sm" loading={busy} onClick={() => void save()}>
                    Save
                </Button>
            </div>
        </div>
    );
}
