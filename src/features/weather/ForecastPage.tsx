import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Card, Spinner, Stack } from '../../components/ui';
import { HouseholdShell } from '../households/HouseholdShell';
import { WeatherIcon } from './WeatherIcon';
import { useForecast, usePersonalWeatherSpot } from './weatherApi';
import { dailyForecast } from './weatherMath';

/**
 * The forecast (owner, Dec 5, 2026): the days ahead for the same place as the
 * Today card, reached by opening its weather. The National Weather Service
 * gives up to seven days; each day shows its high and low, words, chance of
 * rain or snow, wind and the longer summary.
 */
export function ForecastPage() {
    return (
        <HouseholdShell>
            {(household) => <ForecastView householdId={household.id} />}
        </HouseholdShell>
    );
}

function ForecastView({ householdId }: { householdId: string }) {
    const spot = usePersonalWeatherSpot(householdId);
    const { periods, place, loading, error } = useForecast(spot.lat, spot.lon);
    const days = useMemo(() => dailyForecast(periods), [periods]);

    const where =
        spot.source === 'device' ? 'where you are' : spot.source === 'zip' ? 'your ZIP' : 'home';

    return (
        <Stack gap="lg" className="forecast-page">
            <Card elevated className="forecast">
                <header className="page-heading">
                    <p className="eyebrow">Forecast</p>
                    <h2>The days ahead</h2>
                    <p className="muted">
                        {place ? `${place} (${where})` : 'Your weather'}
                        {spot.fallback ? ` · ${spot.fallback}` : ''} · Up to seven days from the
                        National Weather Service ·{' '}
                        <Link className="link" to="/account?tab=weather">
                            Change where your weather comes from
                        </Link>{' '}
                        ·{' '}
                        <Link className="link" to={`/h/${householdId}/calendar`}>
                            Back to the calendar
                        </Link>
                    </p>
                </header>

                {spot.loading ? (
                    <Spinner />
                ) : spot.lat === null || spot.lon === null ? (
                    <p className="muted">
                        Choose a place in your profile to see the forecast. The Host can add the
                        household's ZIP code, or you can choose your own.
                    </p>
                ) : loading && periods.length === 0 ? (
                    <Spinner />
                ) : error ? (
                    <Alert tone="error">The forecast isn't available right now. Try again later.</Alert>
                ) : days.length === 0 ? (
                    <p className="muted">The Weather Service has no forecast for this place yet.</p>
                ) : (
                    <ol className="forecast__days list-reset">
                        {days.map((day, index) => {
                            const shown = day.day ?? day.night;
                            const words = day.day?.shortForecast ?? day.night?.shortForecast;
                            const nightWords =
                                day.day && day.night && day.night.shortForecast !== day.day.shortForecast
                                    ? day.night.shortForecast
                                    : null;
                            const label =
                                index === 0
                                    ? 'Today'
                                    : new Date(`${day.key}T12:00:00`).toLocaleDateString(undefined, {
                                          weekday: 'long',
                                          month: 'short',
                                          day: 'numeric',
                                      });

                            return (
                                <li key={day.key} className="forecast-day">
                                    <div className="forecast-day__head">
                                        <h3 className="forecast-day__name">
                                            <time dateTime={day.key}>{label}</time>
                                        </h3>
                                        <span className="forecast-day__temps">
                                            <span className="forecast-day__icon" aria-hidden="true">
                                                <WeatherIcon period={shown} />
                                            </span>
                                            {day.high !== null && (
                                                <span className="forecast-day__high">{day.high}°</span>
                                            )}
                                            {day.low !== null && (
                                                <span className="forecast-day__low">{day.low}°</span>
                                            )}
                                        </span>
                                    </div>
                                    <p className="forecast-day__words">
                                        {words ?? 'No details'}
                                        {nightWords ? `, then ${nightWords.toLowerCase()} overnight` : ''}
                                    </p>
                                    <p className="forecast-day__meta">
                                        {day.chance !== null && day.chance > 0 && (
                                            <span>{day.chance}% chance of rain or snow</span>
                                        )}
                                        {day.wind && <span>Wind {day.wind}</span>}
                                    </p>
                                    {day.detail && (
                                        <p className="forecast-day__detail muted">{day.detail}</p>
                                    )}
                                </li>
                            );
                        })}
                    </ol>
                )}
            </Card>
        </Stack>
    );
}
