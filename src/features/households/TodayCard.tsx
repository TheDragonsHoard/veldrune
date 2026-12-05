import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
    CloudIcon,
    FogIcon,
    IceIcon,
    MoonIcon,
    PartlyIcon,
    PartlyNightIcon,
    RainIcon,
    SnowIcon,
    StormIcon,
    SunIcon,
    UmbrellaIcon,
    WindIcon,
} from '../../components/icons';
import { Card, Spinner, Stack } from '../../components/ui';
import { dayKey, formatEventTime, groupEventsByDay } from '../calendar/calendarUtils';
import { useEvents } from '../calendar/useEvents';
import { doseState, doseSummaryText, formatMoment, tallyDoses } from '../meds/medMath';
import { useMedDay } from '../meds/medsApi';
import { useAccess } from '../members/useAccess';
import { useForecast, usePersonalWeatherSpot } from '../weather/weatherApi';
import { fahrenheit, todayWeather, weatherKind, type WeatherKind, type WeatherPeriod } from '../weather/weatherMath';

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

const ICONS: Record<WeatherKind, ReactNode> = {
    storm: <StormIcon />,
    snow: <SnowIcon />,
    ice: <IceIcon />,
    rain: <RainIcon />,
    fog: <FogIcon />,
    wind: <WindIcon />,
    cloud: <CloudIcon />,
    partly: <PartlyIcon />,
    clear: <SunIcon />,
};

function weatherIcon(p: WeatherPeriod): ReactNode {
    const kind = weatherKind(p.shortForecast);
    if (!p.isDaytime && kind === 'clear') return <MoonIcon />;
    if (!p.isDaytime && kind === 'partly') return <PartlyNightIcon />;
    return ICONS[kind];
}

/**
 * The overview's Today card (owner, Dec 4, 2026): today's date, the weather
 * for today and tonight, today's events, and whatever else the day holds
 * (houseplant care), passed in as children. The full calendar is its own tab.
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
        <Card elevated className="today-card">
            <Stack gap="md">
                <header className="today-card__header">
                    <p className="eyebrow">Today</p>
                    <h2 className="today-card__date">{now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
                </header>

                <TodayWeatherLine householdId={householdId} today={today} />

                <TodaySection
                    id="today-events"
                    title="On the calendar"
                    link={{ to: `/h/${householdId}/calendar`, label: 'Open the calendar' }}
                >
                    {loading && events.length === 0 ? (
                        <Spinner />
                    ) : todays.length === 0 ? (
                        <p className="muted">Nothing on the calendar today.</p>
                    ) : (
                        <ul className="list-reset today-events">
                            {todays.map((event) => (
                                <li key={event.id} className="today-event">
                                    <span className="today-event__time">{formatEventTime(event)}</span>
                                    <Link to={`/h/${householdId}/calendar?event=${event.id}`} className="link today-event__title">
                                        {event.title}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </TodaySection>

                <TodayMedicines householdId={householdId} myPersonId={myPersonId} />

                {nextAppointment && (
                    <TodaySection
                        id="today-health"
                        title="Next health appointment"
                        link={{ to: `/h/${householdId}/health?tab=journal`, label: 'Health journal' }}
                    >
                        <p className="today-appointment">
                            <Link
                                to={`/h/${householdId}/calendar?event=${nextAppointment.id}`}
                                className="link"
                            >
                                {nextAppointment.title}
                            </Link>
                            <span className="muted"> · {appointmentWhen(nextAppointment.starts_at)}</span>
                        </p>
                    </TodaySection>
                )}

                {children}
            </Stack>
        </Card>
    );
}

/** A titled block of the Today card, with an optional link at its end. */
function TodaySection({
    id,
    title,
    link,
    children,
}: {
    id: string;
    title: string;
    link?: { to: string; label: string };
    children: ReactNode;
}) {
    return (
        <section className="today-section" aria-labelledby={id}>
            <div className="today-section__head">
                <h3 id={id} className="today-section__title">
                    {title}
                </h3>
                {link && (
                    <Link to={link.to} className="link today-section__more">
                        {link.label}
                    </Link>
                )}
            </div>
            {children}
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
        <TodaySection
            id="today-medicines"
            title="Medicines today"
            link={{ to: `/h/${householdId}/health?tab=meds`, label: 'Open Meds' }}
        >
            <p className="today-medicines">
                <span>{summary}</span>
                {attention.length === 0 && next && (
                    <span className="muted">
                        Next: {next.dose.name} at {formatMoment(next.dose.due_at)}
                    </span>
                )}
            </p>
            {attention.length > 0 && (
                <ul className="list-reset today-events">
                    {attention.slice(0, 3).map(({ dose, state }) => (
                        <li key={`${dose.medication_id}-${dose.due_at}`} className="today-event">
                            <time className="today-event__time" dateTime={dose.due_at}>
                                {formatMoment(dose.due_at)}
                            </time>
                            <span className="today-medicines__what">
                                <span className={state === 'late' ? 'pill pill--alert' : 'pill pill--warn'}>
                                    {state === 'late' ? 'Late' : 'Due'}
                                </span>{' '}
                                {dose.name}
                                {dose.dose ? ` ${dose.dose}` : ''}
                                {dose.person_id !== myPersonId && (
                                    <span className="muted"> · {dose.person_name}</span>
                                )}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </TodaySection>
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
            <p className="muted today-weather today-weather--empty">
                {spot.fallback ? `${spot.fallback} ` : ''}
                {access.can('manage_household') ? (
                    <>
                        Add the household's ZIP code in{' '}
                        <Link className="link" to="/account?tab=household">
                            your profile
                        </Link>{' '}
                        to see the weather here, or{' '}
                        <Link className="link" to="/account?tab=weather">
                            choose your own
                        </Link>
                        .
                    </>
                ) : (
                    <>
                        The weather shows here once the Host adds the household's ZIP code, or{' '}
                        <Link className="link" to="/account?tab=weather">
                            choose your own location
                        </Link>
                        .
                    </>
                )}
            </p>
        );
    }
    if (loading && periods.length === 0) return <Spinner />;
    if (error) return <p className="muted today-weather">The forecast isn't available right now.</p>;

    const { day, night, chance } = todayWeather(periods, today);
    if (!day && !night) return null;
    const main = day ?? night!;
    const where = spot.source === 'device' ? 'where you are' : spot.source === 'zip' ? 'your ZIP' : 'home';
    return (
        <section className="today-weather" aria-label="Weather today">
            <span className="today-weather__icon" aria-hidden="true">
                {weatherIcon(main)}
            </span>
            <span className="today-weather__main">
                <span className="today-weather__temps">
                    {day && <span>High {fahrenheit(day)}°</span>}
                    {night && <span>Low {fahrenheit(night)}°</span>}
                </span>
                <span className="today-weather__words">
                    {main.shortForecast}
                    {day && night && night.shortForecast && night.shortForecast !== day.shortForecast ? `, then ${night.shortForecast.toLowerCase()} tonight` : ''}
                </span>
                <span className="today-weather__place muted">
                    {place ? `${place} (${where})` : `Weather at ${where}`}
                    {spot.fallback && ` · ${spot.fallback}`} · {change}
                </span>
                <span className="today-weather__more muted">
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
                </span>
            </span>
        </section>
    );
}
