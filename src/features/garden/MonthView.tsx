import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeftIcon, ChevronRightIcon } from '../../components/icons';
import { Alert, Button, IconButton, Row, RowList } from '../../components/ui';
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

    if (!settings) {
        return <p className="section__note">Once the garden's location is set, this month's jobs show here.</p>;
    }

    const frostThisMonth = [
        frost && frost.lastSpring.slice(0, 2) === month.slice(5) ? `Average last spring frost: ${monthDay(frost.lastSpring)}` : null,
        frost && frost.firstFall.slice(0, 2) === month.slice(5) ? `Average first fall frost: ${monthDay(frost.firstFall)}` : null,
    ].filter(Boolean);

    return (
        <>
            <div className="garden-month-nav" role="group" aria-label="Month">
                <IconButton label="Previous month" icon={<ChevronLeftIcon />} size="sm" onClick={() => goTo(shiftMonth(month, -1))} />
                <h2 className="garden-month-nav__label" aria-live="polite">
                    {monthLabel(month)}
                </h2>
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

            <section className="section">
                <div className="section-head">
                    <h3 className="section-head__title">{ourCrops.length === 0 || showAll ? 'Jobs this month' : 'Jobs for your crops'}</h3>
                    {ourCrops.length > 0 && (
                        <Button size="sm" variant="ghost" aria-pressed={showAll} onClick={() => setShowAll((s) => !s)}>
                            {showAll ? 'Just our crops' : 'All crops'}
                        </Button>
                    )}
                </div>
                {ourCrops.length === 0 && (
                    <p className="section__note">Showing every crop. Pick the ones you grow on the Our garden tab to see just yours.</p>
                )}
                {!frost ? (
                    <p className="section__note">Frost is rare here, so timings from frost dates don't apply. Plant cool-season crops in the cooler months.</p>
                ) : byKind.length === 0 ? (
                    <p className="section__note">Nothing to start or plant this month. A good month for planning, tidying beds and ordering seed.</p>
                ) : (
                    byKind.map((group) => (
                        <div key={group.kind} className="section">
                            <div className="section-head section-head--sub">
                                <h4 className="section-head__title">{TASK_LABELS[group.kind]}</h4>
                                <span className="section-head__figure">{group.tasks.length}</span>
                            </div>
                            <RowList label={TASK_LABELS[group.kind]}>
                                {group.tasks.map((task) => (
                                    <JobRow key={`${task.cropKey}-${task.kind}-${task.from}`} householdId={householdId} task={task} today={today} />
                                ))}
                            </RowList>
                        </div>
                    ))
                )}
            </section>

            {harvests.length > 0 && (
                <section className="section">
                    <div className="section-head">
                        <h3 className="section-head__title">Ready to harvest</h3>
                        <span className="section-head__figure">{harvests.length}</span>
                    </div>
                    <RowList label="Ready to harvest">
                        {harvests.map((p) => (
                            <Row
                                key={p.id}
                                title={
                                    <Link to={`/h/${householdId}/garden/${p.crop_key}`} className="link">
                                        {cropByKey(p.crop_key)?.name ?? p.crop_key}
                                    </Link>
                                }
                                meta={p.variety ? `Grown from ${p.variety}` : undefined}
                                figure={dateRange(p.harvest_from!, p.harvest_to!)}
                            />
                        ))}
                    </RowList>
                </section>
            )}

            <SkySection month={month} today={today} lat={settings.lat} lon={settings.lon} />
        </>
    );
}

function JobRow({ householdId, task, today }: { householdId: string; task: GardenTask; today: string }) {
    const crop = cropByKey(task.cropKey);
    const state = task.to < today ? 'past' : task.from <= today ? 'now' : 'soon';
    return (
        <Row
            title={
                <>
                    <Link to={`/h/${householdId}/garden/${task.cropKey}`} className="link">
                        {task.cropName}
                    </Link>
                    {state === 'now' && <span className="ledger-row__meta"> · Now</span>}
                </>
            }
            meta={[TASK_LABELS[task.kind], crop?.tip].filter(Boolean).join(' · ')}
            figure={dateRange(task.from, task.to)}
            done={state === 'past'}
        />
    );
}

/** "tonight", "Saturday night": a period's name in the middle of a sentence. */
function nightName(name: string): string {
    return name.toLowerCase() === 'tonight' ? 'tonight' : name.replace(/\bNight\b/, 'night');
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
                Frost likely {nights.map((n) => `${nightName(n.name)} (${n.low}°F)`).join(', ')}. Cover or bring in tender plants.
                Forecast from the National Weather Service.
            </Alert>
        );
    }
    return lows.length ? (
        <p className="section__note garden-forecast">
            No frost in the forecast from the National Weather Service. Next lows:{' '}
            {lows.map((p) => `${p.name} ${p.temperature}°${p.temperatureUnit}`).join(' · ')}.
        </p>
    ) : null;
}

/** The moon this month and today's daylight (or mid-month's, for other months). */
function SkySection({ month, today, lat, lon }: { month: string; today: string; lat: number | null; lon: number | null }) {
    const phases = moonPhasesBetween(`${month}-01`, lastDayOf(month));
    const day = today.slice(0, 7) === month ? today : `${month}-15`;
    const sun = lat !== null && lon !== null ? sunTimes(day, lat, lon) : null;
    return (
        <section className="section">
            <div className="section-head">
                <h3 className="section-head__title">Sky</h3>
            </div>
            {sun && (
                <p className="section__note">
                    {day === today ? 'Today' : shortDate(day)}: sunrise {timeOfDay(sun.sunrise)}, sunset {timeOfDay(sun.sunset)},{' '}
                    {duration(sun.sunset.getTime() - sun.sunrise.getTime())} of daylight
                </p>
            )}
            <RowList label="Moon phases">
                {phases.map((p) => (
                    <Row
                        key={`${p.phase}-${p.date}`}
                        leading={<span className={`garden-moon__icon garden-moon__icon--${p.phase}`} aria-hidden="true" />}
                        title={MOON_LABELS[p.phase]}
                        figure={`about ${shortDate(p.date)}`}
                    />
                ))}
            </RowList>
            <p className="section__note">Moon dates are worked out from the average lunar month and can be a day off.</p>
        </section>
    );
}
