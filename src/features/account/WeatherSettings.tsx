import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { getRememberedHousehold, useHouseholds } from '../households';
import { lookUpZip } from '../location/locationApi';
import { deviceLocation, saveMyWeather, useForecast, useMyWeather, usePersonalWeatherSpot, useWeatherPlace, type MyWeather, type WeatherMode } from '../weather/weatherApi';

/** The household this person last opened, else their first. */
function useHomeHousehold() {
    const { households, loading } = useHouseholds();
    const remembered = getRememberedHousehold();
    const home = households.find((h) => h.id === remembered) ?? households[0] ?? null;
    return { home, households, loading };
}

/**
 * Profile > Weather (plant_weather_profile_phase54): where this person's own
 * weather (the overview's Today card) comes from. The garden and houseplant
 * advice always use the household's place.
 */
export function WeatherSettings() {
    const mine = useMyWeather();
    if (mine.loading && !mine.data) return <Spinner />;
    if (mine.error) return <Alert tone="error">{mine.error}</Alert>;
    return <WeatherForm saved={mine.data!} />;
}

function WeatherForm({ saved }: { saved: MyWeather }) {
    const { home } = useHomeHousehold();
    const homeId = home?.id ?? '';
    const homePlace = useWeatherPlace(homeId);
    const [mode, setMode] = useState<WeatherMode>(saved.mode);
    const [zip, setZip] = useState(saved.zip ?? '');
    const [found, setFound] = useState<{ zip: string; lat: number; lon: number } | null>(
        saved.zip && saved.lat !== null && saved.lon !== null ? { zip: saved.zip, lat: saved.lat, lon: saved.lon } : null,
    );
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [zipError, setZipError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    async function lookUp(e: FormEvent) {
        e.preventDefault();
        if (!/^\d{5}$/.test(zip)) {
            setZipError('Enter a 5-digit ZIP code.');
            return;
        }
        setZipError(null);
        if (!homeId) {
            setError('Join a household first, or use the household\u2019s own location.');
            return;
        }
        setBusy('zip');
        setError(null);
        try {
            // The same server-side lookup Manage uses; the browser asks nothing
            const z = await lookUpZip(homeId, zip);
            setFound({ zip: z.zip, lat: z.lat, lon: z.lon });
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    async function save() {
        setError(null);
        setNotice(null);
        if (mode === 'zip' && (!found || found.zip !== zip)) {
            setError('Look up the ZIP code first.');
            return;
        }
        setBusy('save');
        try {
            // Ask now, so a blocked location shows here rather than on the overview
            if (mode === 'device') await deviceLocation();
            await saveMyWeather({ mode, zip: found?.zip ?? null, lat: found?.lat ?? null, lon: found?.lon ?? null });
            setNotice('Saved. The Today card on the overview now uses it.');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    const homeText = !home
        ? 'You are not in a household yet.'
        : homePlace.data
          ? `${home.name}: ZIP ${homePlace.data.zip}.`
          : `${home.name} has no ZIP code yet; a Host can add it under Household.`;

    return (
        <Stack gap="md">
            <fieldset className="profile-choices">
                <legend className="field__label">Show the weather for</legend>
                <label className="share-option">
                    <input type="radio" name="weatherMode" checked={mode === 'household'} onChange={() => setMode('household')} />
                    <span>
                        <strong>Home</strong>
                        <span className="profile-choices__hint">The household's location. {homeText}</span>
                    </span>
                </label>
                <label className="share-option">
                    <input type="radio" name="weatherMode" checked={mode === 'device'} onChange={() => setMode('device')} />
                    <span>
                        <strong>Where I am</strong>
                        <span className="profile-choices__hint">
                            This phone or computer's location, so the weather follows you. Your browser asks first; the location is only sent to the
                            Weather Service for the forecast and never saved.
                        </span>
                    </span>
                </label>
                <label className="share-option">
                    <input type="radio" name="weatherMode" checked={mode === 'zip'} onChange={() => setMode('zip')} />
                    <span>
                        <strong>A ZIP code of my own</strong>
                        <span className="profile-choices__hint">Work, school, or anywhere you'd rather see.</span>
                    </span>
                </label>
            </fieldset>

            {mode === 'zip' && (
                <form className="deals-zip" onSubmit={(e) => void lookUp(e)}>
                    <FormField label="ZIP code" htmlFor="myWeatherZip" error={zipError ?? undefined}>
                        <Input
                            id="myWeatherZip"
                            inputMode="numeric"
                            maxLength={5}
                            value={zip}
                            onChange={(e) => {
                                setZip(e.target.value.replace(/\D/g, ''));
                                setZipError(null);
                            }}
                        />
                    </FormField>
                    <Button type="submit" variant="secondary" loading={busy === 'zip'}>
                        Look up
                    </Button>
                </form>
            )}
            {mode === 'zip' && found && found.zip === zip && <p className="muted">Found ZIP {found.zip}.</p>}

            {error && <Alert tone="error">{error}</Alert>}
            {notice && <Alert tone="success">{notice}</Alert>}
            <div className="row">
                <Button loading={busy === 'save'} onClick={() => void save()}>
                    Save
                </Button>
            </div>
            {homeId && <NowShowing householdId={homeId} />}
            <p className="muted">The garden's frost warnings and the houseplant advice always use the household's location, where the plants are.</p>
        </Stack>
    );
}

/** What the Today card shows with the saved choice. */
function NowShowing({ householdId }: { householdId: string }) {
    const spot = usePersonalWeatherSpot(householdId);
    const { place } = useForecast(spot.lat, spot.lon);
    if (spot.loading) return null;
    if (spot.lat === null) return <p className="muted">{spot.fallback ?? 'No location yet, so the Today card has no weather.'}</p>;
    return (
        <p className="muted">
            The Today card shows the weather for <strong>{place ?? 'your chosen spot'}</strong>
            {spot.fallback ? ` (${spot.fallback})` : ''}.
        </p>
    );
}
