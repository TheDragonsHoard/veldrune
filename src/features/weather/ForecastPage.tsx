import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Page, Row, RowList, Spinner } from '../../components/ui';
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
        <Page
            eyebrow="Forecast"
            title="The days ahead"
            purpose={
                <>
                    {place ? `${place} (${where})` : 'Your weather'}
                    {spot.fallback ? ` · ${spot.fallback}` : ''}
                    {' · '}Up to seven days from the National Weather Service{' · '}
                    <Link className="link" to="/account?tab=weather">
                        Change where your weather comes from
                    </Link>
                    {' · '}
                    <Link className="link" to={`/h/${householdId}/calendar`}>
                        Back to the calendar
                    </Link>
                </>
            }
            frame="read"
        >
            {spot.loading ? (
                <Spinner />
            ) : spot.lat === null || spot.lon === null ? (
                <div className="weather__empty">
                    <p className="empty-line">
                        The forecast needs a place. A Host can add the household&rsquo;s ZIP code in Manage, or you can
                        choose your own in{' '}
                        <Link className="link" to="/account?tab=weather">
                            your weather settings
                        </Link>
                        .
                    </p>
                    <Link className="btn btn--primary btn--sm" to={`/h/${householdId}/manage`}>
                        Set the household location
                    </Link>
                </div>
            ) : loading && periods.length === 0 ? (
                <Spinner />
            ) : error ? (
                <Alert tone="error">The forecast isn't available right now. Try again later.</Alert>
            ) : days.length === 0 ? (
                <p className="empty-line">The Weather Service has no forecast for this place yet.</p>
            ) : (
                <RowList label="The days ahead">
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
                            <Row
                                key={day.key}
                                className="forecast-day"
                                leading={
                                    <span className="forecast-day__icon" aria-hidden="true">
                                        <WeatherIcon period={shown} />
                                    </span>
                                }
                                title={<time dateTime={day.key}>{label}</time>}
                                meta={
                                    <>
                                        <span className="forecast-day__words">
                                            {words ?? 'No details'}
                                            {nightWords ? `, then ${nightWords.toLowerCase()} overnight` : ''}
                                        </span>
                                        {(day.chance !== null || day.wind) && (
                                            <span className="forecast-day__meta">
                                                {day.chance !== null && day.chance > 0 && (
                                                    <span>{day.chance}% chance of rain or snow</span>
                                                )}
                                                {day.wind && <span>Wind {day.wind}</span>}
                                            </span>
                                        )}
                                        {day.detail && (
                                            <span className="forecast-day__detail">{day.detail}</span>
                                        )}
                                    </>
                                }
                                figure={
                                    <span className="forecast-day__temps">
                                        {day.high !== null && (
                                            <span className="forecast-day__high">{day.high}°</span>
                                        )}
                                        {day.low !== null && (
                                            <span className="forecast-day__low">{day.low}°</span>
                                        )}
                                    </span>
                                }
                            />
                        );
                    })}
                </RowList>
            )}
        </Page>
    );
}
