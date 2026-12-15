import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { UmbrellaIcon } from '../../components/icons';
import { Caps, Row, RowList, Spinner } from '../../components/ui';
import { dayKey, formatEventTime, groupEventsByDay } from '../calendar/calendarUtils';
import { useEvents } from '../calendar/useEvents';
import { doseState, doseSummaryText, formatMoment, tallyDoses } from '../meds/medMath';
import { useMedDay } from '../meds/medsApi';
import { MEAL_LABELS, MEALS, plannedFor, weekDays, weekStart } from '../meals/mealMath';
import { useMeals } from '../meals/mealsApi';
import { useAccess } from '../members/useAccess';
import { useForecast, usePersonalWeatherSpot } from '../weather/weatherApi';
import { WeatherIcon } from '../weather/WeatherIcon';
import { fahrenheit, todayWeather } from '../weather/weatherMath';

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Today at 9:00 AM", or the weekday and date for a later visit. */
function appointmentWhen(startsAt: string): string {
    const at = new Date(startsAt);
    const now = new Date();
    const day = at.toDateString() === now.toDateString()
        ? 'Today'
        : at.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const time = at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return `${day} at ${time}`;
}

/**
 * The overview's Today panel (owner, Dec 4, 2026; rebuilt Dec 6, 2026 on The
 * Estate Ledger): the weather first, then the day's sections as ruled blocks —
 * the calendar, medicines, the next health appointment, and whatever else the
 * day holds (houseplant care), passed in as children. The full calendar is its
 * own tab.
 */
export function TodayCard({ householdId, children }: { householdId: string; children?: ReactNode }) {
    const now = useMemo(() => new Date(), []);
    const today = dayKey(now);
    const { events, loading, myPersonId } = useEvents(householdId);
    const todays = useMemo(() => groupEventsByDay(events).get(today) ?? [], [events, today]);
    // The next visit added from Health > Journal, already on the calendar, as a line of its own.
    const nextAppointment = useMemo(() => {
        const limit = now.getTime() + 60 * DAY_MS;
        return (
            events.find((event) => {
                if (!event.health_person_id) return false;
                const at = new Date(event.starts_at).getTime();
                return at >= now.getTime() && at <= limit;
            }) ?? null
        );
    }, [events, now]);

    return (
        <section className="today-card" aria-label="The day">
            <TodayWeatherLine householdId={householdId} today={today} />

            <section className="dash-block" aria-labelledby="today-events">
                <div className="dash-head">
                    <h3 id="today-events" className="dash-head__title">
                        On the calendar
                    </h3>
                    <Link to={`/h/${householdId}/calendar`} className="link dash-head__more">
                        Full calendar
                    </Link>
                </div>
                {loading && events.length === 0 ? (
                    <Spinner />
                ) : todays.length === 0 ? (
                    <p className="empty-line">Nothing on the calendar today.</p>
                ) : (
                    <RowList>
                        {todays.map((event) => (
                            <Row
                                key={event.id}
                                title={
                                    <Link
                                        to={`/h/${householdId}/calendar?event=${event.id}`}
                                        className="link"
                                    >
                                        {event.title}
                                    </Link>
                                }
                                figure={<time>{formatEventTime(event)}</time>}
                            />
                        ))}
                    </RowList>
                )}
            </section>

            <TodayMeals householdId={householdId} today={today} />

            <TodayMedicines householdId={householdId} myPersonId={myPersonId} />

            {nextAppointment && (
                <section className="dash-block" aria-labelledby="today-health">
                    <div className="dash-head">
                        <h3 id="today-health" className="dash-head__title">
                            Next health appointment
                        </h3>
                        <Link to={`/h/${householdId}/health?tab=journal`} className="link dash-head__more">
                            Health journal
                        </Link>
                    </div>
                    <p className="dash-note">
                        <Link to={`/h/${householdId}/calendar?event=${nextAppointment.id}`} className="link">
                            {nextAppointment.title}
                        </Link>
                        <span className="muted"> · {appointmentWhen(nextAppointment.starts_at)}</span>
                    </p>
                </section>
            )}

            {children}
        </section>
    );
}

/**
 * What the household planned to eat today, in the order of the day (Kitchen >
 * Suggested meals). Reads the same week as the Kitchen tab's meals section, so
 * the two share one cached copy; nothing planned means no block at all.
 */
function TodayMeals({ householdId, today }: { householdId: string; today: string }) {
    const week = weekDays(weekStart(today));
    const { meals, loading } = useMeals(householdId, week[0], week[6]);
    const planned = MEALS.flatMap((meal) => plannedFor(meals, today, meal).map((item) => ({ meal, item })));

    if (loading || planned.length === 0) return null;

    return (
        <section className="dash-block" aria-labelledby="today-meals">
            <div className="dash-head">
                <h3 id="today-meals" className="dash-head__title">
                    Meals today
                </h3>
                <Link to={`/h/${householdId}/kitchen?tab=meals`} className="link dash-head__more">
                    Plan the week
                </Link>
            </div>
            <RowList>
                {planned.map(({ meal, item }) => (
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
                        figure={<span>{MEAL_LABELS[meal]}</span>}
                    />
                ))}
            </RowList>
        </section>
    );
}

/**
 * Today's medicines, kept short: what is late or due, named, and a count of
 * the rest. One medication_day() call, shared with the Meds tab.
 */
function TodayMedicines({ householdId, myPersonId }: { householdId: string; myPersonId: string | null }) {
    const { doses, loading } = useMedDay(householdId);
    const [now] = useState(() => new Date());

    if (loading) return null;
    const scheduled = doses.filter((dose) => dose.scheduled);
    if (scheduled.length === 0) return null;

    const states = scheduled.map((dose) => ({ dose, state: doseState(dose.due_at, dose.status, now) }));
    const attention = states
        .filter((item) => item.state === 'late' || item.state === 'due')
        .sort((a, b) => a.dose.due_at.localeCompare(b.dose.due_at));
    const next = states
        .filter((item) => item.state === 'later')
        .sort((a, b) => a.dose.due_at.localeCompare(b.dose.due_at))[0];
    const summary = doseSummaryText(tallyDoses(states.map((item) => item.state)));

    return (
        <section className="dash-block" aria-labelledby="today-medicines">
            <div className="dash-head">
                <h3 id="today-medicines" className="dash-head__title">
                    Medicines today
                </h3>
                <Link to={`/h/${householdId}/health?tab=meds`} className="link dash-head__more">
                    Open Meds
                </Link>
            </div>
            <p className="dash-note">
                {summary}
                {attention.length === 0 && next && (
                    <span className="muted">
                        {' '}
                        Next: {next.dose.name} at {formatMoment(next.dose.due_at)}
                    </span>
                )}
            </p>
            {attention.length > 0 && (
                <RowList>
                    {attention.slice(0, 3).map(({ dose, state }) => (
                        <Row
                            key={`${dose.medication_id}-${dose.due_at}`}
                            title={
                                <>
                                    <Caps as="span" className={state === 'late' ? 'pill pill--alert' : 'pill pill--warn'}>
                                        {state === 'late' ? 'Late' : 'Due'}
                                    </Caps>{' '}
                                    {dose.name}
                                    {dose.dose ? ` ${dose.dose}` : ''}
                                    {dose.person_id !== myPersonId && <span className="muted"> · {dose.person_name}</span>}
                                </>
                            }
                            figure={<time dateTime={dose.due_at}>{formatMoment(dose.due_at)}</time>}
                        />
                    ))}
                </RowList>
            )}
        </section>
    );
}

function TodayWeatherLine({ householdId, today }: { householdId: string; today: string }) {
    const spot = usePersonalWeatherSpot(householdId);
    const access = useAccess(householdId);
    const { lat, lon } = spot;
    const { periods, place, loading, error } = useForecast(lat, lon);
    const change = (
        <Link className="link" to="/account?tab=weather">
            {spot.source === 'household' && !spot.fallback ? 'Use where you are' : 'Change'}
        </Link>
    );

    if (spot.loading) return null;
    if (lat === null || lon === null) {
        return (
            <div className="weather__empty">
                <p className="empty-line">
                    {spot.fallback ? `${spot.fallback} ` : ''}
                    {access.can('manage_household')
                        ? "Add the household's ZIP code and the weather will show here."
                        : "The weather shows here once a Host adds the household's ZIP code."}{' '}
                    <Link className="link" to="/account?tab=weather">
                        Use where you are instead
                    </Link>
                    .
                </p>
                {access.can('manage_household') && (
                    <Link className="btn btn--primary btn--sm" to={`/h/${householdId}/manage`}>
                        Set the household location
                    </Link>
                )}
            </div>
        );
    }
    if (loading && periods.length === 0) return <Spinner />;
    if (error) return <p className="empty-line weather__empty">The forecast isn't available right now.</p>;

    const { day, night, chance } = todayWeather(periods, today);
    if (!day && !night) return null;
    const main = day ?? night!;
    const where = spot.source === 'device' ? 'where you are' : spot.source === 'zip' ? 'your ZIP' : 'home';
    return (
        <section className="weather" aria-label="Weather today">
            {/* The forecast opens in full from here, for the same place */}
            <Link className="weather__link" to={`/h/${householdId}/calendar/forecast`}>
                <span className="weather__icon" aria-hidden="true">
                    <WeatherIcon period={main} />
                </span>
                <span className="weather__main">
                    <span className="weather__temps">
                        {day && <span className="weather__temp">High {fahrenheit(day)}°</span>}
                        {night && (
                            <span className="weather__temp weather__temp--low">Low {fahrenheit(night)}°</span>
                        )}
                    </span>
                    <span className="weather__words">
                        {main.shortForecast}
                        {day && night && night.shortForecast && night.shortForecast !== day.shortForecast
                            ? `, then ${night.shortForecast.toLowerCase()} tonight`
                            : ''}
                    </span>
                    <span className="weather__open">See the full forecast</span>
                </span>
            </Link>
            <p className="weather__meta">
                <span>
                    {place ? `${place} (${where})` : `Weather at ${where}`}
                    {spot.fallback && ` · ${spot.fallback}`} · {change}
                </span>
                {chance !== null && chance > 0 && (
                    <span>
                        <UmbrellaIcon /> {chance}% chance of rain or snow
                    </span>
                )}
                {main.windSpeed && (
                    <span>
                        Wind {main.windDirection ? `${main.windDirection} ` : ''}
                        {main.windSpeed}
                    </span>
                )}
                <span>Forecast from the National Weather Service</span>
            </p>
        </section>
    );
}
