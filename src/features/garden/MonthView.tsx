import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeftIcon, ChevronRightIcon } from '../../components/icons';
import { Alert, Button, Card, IconButton, Stack } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useForecast, type GardenData } from './gardenApi';
import { dateRange, duration, lastDayOf, localToday, monthDay, monthLabel, shiftMonth, shortDate, timeOfDay } from './gardenText';
import {
    CROPS,
    cropByKey,
    frostNights,
    MOON_LABELS,
    moonPhasesBetween,
    sunTimes,
    TASK_LABELS,
    tasksBetween,
    type FrostDates,
    type GardenTask,
    type TaskKind,
} from './guide';

const KIND_ORDER: TaskKind[] = ['indoor', 'transplant', 'sow', 'plant', 'fall', 'pick'];

interface MonthViewProps {
    householdId: string;
    data: GardenData;
}

/** "This month": the jobs for your crops, harvests due, frost, the moon and daylight. */
export function MonthView({ householdId, data }: MonthViewProps) {
    const [params, setParams] = useSearchParams();
    const today = localToday();
    const thisMonth = today.slice(0, 7);
    const raw = params.get('month');
    const month = raw && /^\d{4}-\d{2}$/.test(raw) ? raw : thisMonth;
    const from = `${month}-01`;
    const to = lastDayOf(month);
    const [showAll, setShowAll] = useState(false);

    const settings = data.settings;
    const lastFrost = settings?.last_frost ?? null;
    const firstFrost = settings?.first_frost ?? null;
    const frost: FrostDates | null = lastFrost && firstFrost ? { lastSpring: lastFrost, firstFall: firstFrost } : null;
    // Cheap enough to work out on every render: a few dozen crops, a few windows each
    const ourCrops = CROPS.filter((c) => data.crops.includes(c.key));
    const shown = showAll || ourCrops.length === 0 ? CROPS : ourCrops;
    const tasks = frost ? tasksBetween(shown, frost, from, to) : [];
    const byKind = KIND_ORDER.map((kind) => ({ kind, tasks: tasks.filter((t) => t.kind === kind) })).filter((g) => g.tasks.length);

    const harvests = data.plantings.filter(
        (p) => p.status === 'growing' && p.harvest_from && p.harvest_to && p.harvest_to >= from && p.harvest_from <= to,
    );

    function goTo(next: string) {
        const nextParams = new URLSearchParams(params);
        if (next === thisMonth) nextParams.delete('month');
        else nextParams.set('month', next);
        setParams(nextParams, { replace: true });
    }

    if (!settings) return <Card><p className="muted">Once the garden's location is set, this month's jobs show here.</p></Card>;

    const frostThisMonth = [
        frost && frost.lastSpring.slice(0, 2) === month.slice(5) ? `Average last spring frost: ${monthDay(frost.lastSpring)}` : null,
        frost && frost.firstFall.slice(0, 2) === month.slice(5) ? `Average first fall frost: ${monthDay(frost.firstFall)}` : null,
    ].filter(Boolean);

    return (
        <Stack gap="lg">
            <div className="garden-month-nav" role="group" aria-label="Month">
                <IconButton label="Previous month" icon={<ChevronLeftIcon />} size="sm" onClick={() => goTo(shiftMonth(month, -1))} />
                <h3 className="garden-month-nav__label" aria-live="polite">
                    {monthLabel(month)}
                </h3>
                <IconButton label="Next month" icon={<ChevronRightIcon />} size="sm" onClick={() => goTo(shiftMonth(month, 1))} />
                {month !== thisMonth && (
                    <Button variant="ghost" size="sm" onClick={() => goTo(thisMonth)}>
                        This month
                    </Button>
                )}
            </div>

            {month === thisMonth && settings.lat !== null && settings.lon !== null && <FrostForecast lat={settings.lat} lon={settings.lon} />}
            {frostThisMonth.map((text) => (
                <Alert key={text} tone="info">
                    {text}. Tender plants go out after the spring date and come in before the fall one.
                </Alert>
            ))}

            <div className="garden-grid">
                <Card elevated>
                    <Stack gap="md">
                        <div className="garden-card-head">
                            <h3>{ourCrops.length === 0 || showAll ? 'Jobs this month' : 'Jobs for your crops'}</h3>
                            {ourCrops.length > 0 && (
                                <Button size="sm" variant="ghost" aria-pressed={showAll} onClick={() => setShowAll((s) => !s)}>
                                    {showAll ? 'Just our crops' : 'All crops'}
                                </Button>
                            )}
                        </div>
                        {ourCrops.length === 0 && (
                            <p className="muted">Showing every crop. Pick the ones you grow on the Our garden tab to see just yours.</p>
                        )}
                        {!frost ? (
                            <p className="muted">Frost is rare here, so timings from frost dates don't apply. Plant cool-season crops in the cooler months.</p>
                        ) : byKind.length === 0 ? (
                            <p className="muted">Nothing to start or plant this month. A good month for planning, tidying beds and ordering seed.</p>
                        ) : (
                            byKind.map((group) => (
                                <section key={group.kind} className="garden-jobs" aria-label={TASK_LABELS[group.kind]}>
                                    <h4 className="chore-group__label">{TASK_LABELS[group.kind]}</h4>
                                    <ul className="list-reset garden-jobs__list">
                                        {group.tasks.map((task) => (
                                            <JobRow key={`${task.cropKey}-${task.kind}-${task.from}`} householdId={householdId} task={task} today={today} />
                                        ))}
                                    </ul>
                                </section>
                            ))
                        )}
                    </Stack>
                </Card>

                <Stack gap="lg">
                    {harvests.length > 0 && (
                        <Card>
                            <Stack gap="sm">
                                <h3>Ready to harvest</h3>
                                <ul className="list-reset garden-jobs__list">
                                    {harvests.map((p) => (
                                        <li key={p.id} className="garden-job">
                                            <span className="garden-job__crop">
                                                {cropByKey(p.crop_key)?.name ?? p.crop_key}
                                                {p.variety ? ` (${p.variety})` : ''}
                                            </span>
                                            <span className="muted garden-job__when">{dateRange(p.harvest_from!, p.harvest_to!)}</span>
                                        </li>
                                    ))}
                                </ul>
                            </Stack>
                        </Card>
                    )}
                    <SkyCard month={month} today={today} lat={settings.lat} lon={settings.lon} />
                </Stack>
            </div>
        </Stack>
    );
}

function JobRow({ householdId, task, today }: { householdId: string; task: GardenTask; today: string }) {
    const crop = cropByKey(task.cropKey);
    const state = task.to < today ? 'past' : task.from <= today ? 'now' : 'soon';
    return (
        <li className={cn('garden-job', state === 'past' && 'garden-job--past')}>
            <span className="garden-job__crop">
                <Link to={`/h/${householdId}/garden/${task.cropKey}`} className="link">
                    {task.cropName}
                </Link>
                {state === 'now' && <span className="garden-job__now">Now</span>}
            </span>
            <span className="muted garden-job__when">{dateRange(task.from, task.to)}</span>
            {crop?.tip && <span className="muted garden-job__tip">{crop.tip}</span>}
        </li>
    );
}

/** Frost in the next week, from the National Weather Service. */
function FrostForecast({ lat, lon }: { lat: number; lon: number }) {
    const { periods, loading, error } = useForecast(lat, lon);
    if (loading || error) return null;
    const nights = frostNights(periods);
    const lows = periods.filter((p) => !p.isDaytime).slice(0, 3);
    if (nights.length) {
        return (
            <Alert tone="error">
                Frost likely {nights.map((n) => `${n.name.toLowerCase()} (${n.low}°F)`).join(', ')}. Cover or bring in tender plants.
            </Alert>
        );
    }
    return lows.length ? (
        <p className="muted garden-forecast">
            No frost in the forecast. Next lows: {lows.map((p) => `${p.name} ${p.temperature}°${p.temperatureUnit}`).join(' · ')}.
        </p>
    ) : null;
}

/** The moon this month and today's daylight (or mid-month's, for other months). */
function SkyCard({ month, today, lat, lon }: { month: string; today: string; lat: number | null; lon: number | null }) {
    const phases = moonPhasesBetween(`${month}-01`, lastDayOf(month));
    const day = today.slice(0, 7) === month ? today : `${month}-15`;
    const sun = lat !== null && lon !== null ? sunTimes(day, lat, lon) : null;
    return (
        <Card>
            <Stack gap="sm">
                <h3>Sky</h3>
                {sun && (
                    <p className="garden-sky__sun">
                        {day === today ? 'Today' : shortDate(day)}: sunrise {timeOfDay(sun.sunrise)}, sunset {timeOfDay(sun.sunset)},{' '}
                        {duration(sun.sunset.getTime() - sun.sunrise.getTime())} of daylight
                    </p>
                )}
                <ul className="list-reset garden-moon">
                    {phases.map((p) => (
                        <li key={`${p.phase}-${p.date}`} className="garden-moon__phase">
                            <span className={cn('garden-moon__icon', `garden-moon__icon--${p.phase}`)} aria-hidden="true" />
                            <span>
                                {MOON_LABELS[p.phase]}, <span className="muted">about {shortDate(p.date)}</span>
                            </span>
                        </li>
                    ))}
                </ul>
                <p className="muted garden-sky__note">Moon dates are worked out from the average lunar month and can be a day off.</p>
            </Stack>
        </Card>
    );
}
