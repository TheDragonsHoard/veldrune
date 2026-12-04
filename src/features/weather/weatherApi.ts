import { useCallback } from 'react';
import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import type { WeatherPeriod } from './weatherMath';

/*
  The National Weather Service forecast (free, no key, US only; the browser
  asks it directly and only the coordinates are sent). Where: for the
  household's things (the garden's frost forecast, houseplant weather) the
  place the Host set for the garden (garden_settings, from its ZIP); for the
  Today card, wherever each person chose in their profile (person_weather,
  plant_weather_profile_phase54): the household's place, their own ZIP, or this
  device's location. Calls for the same spot share one cached copy.
*/

export interface Forecast {
    periods: WeatherPeriod[];
    /** The Weather Service's name for the spot ("Nashville, TN"), when it gives one. */
    place: string | null;
}

async function fetchForecast(lat: number, lon: number): Promise<Forecast> {
    const point = await fetch(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`, { signal: AbortSignal.timeout(10_000) });
    if (!point.ok) throw new Error("The Weather Service couldn't be reached.");
    const props = ((await point.json()) as {
        properties?: { forecast?: string; relativeLocation?: { properties?: { city?: string; state?: string } } };
    }).properties;
    const near = props?.relativeLocation?.properties;
    const place = near?.city ? `${near.city}${near.state ? `, ${near.state}` : ''}` : null;
    if (!props?.forecast) return { periods: [], place };
    const forecast = await fetch(props.forecast, { signal: AbortSignal.timeout(10_000) });
    if (!forecast.ok) throw new Error("The forecast isn't available right now.");
    const periods = ((await forecast.json()) as { properties?: { periods?: WeatherPeriod[] } }).properties?.periods ?? [];
    return { periods, place };
}

const NO_PERIODS: WeatherPeriod[] = [];
const NO_FORECAST: Forecast = { periods: NO_PERIODS, place: null };

export function useForecast(lat: number | null, lon: number | null) {
    const load = useCallback(() => (lat === null || lon === null ? Promise.resolve(NO_FORECAST) : fetchForecast(lat, lon)), [lat, lon]);
    // The Weather Service updates hourly; no need to ask more often
    const query = useAsyncData(['weather', lat, lon], load, undefined, {
        staleTime: 60 * 60_000,
        refetchOnWindowFocus: false,
        enabled: lat !== null && lon !== null,
    });
    return { periods: query.data?.periods ?? NO_PERIODS, place: query.data?.place ?? null, loading: query.loading, error: query.error };
}

export interface WeatherPlace {
    zip: string;
    lat: number | null;
    lon: number | null;
}

/** Where the household is, if the Host has set the garden's ZIP. */
export function useWeatherPlace(householdId: string) {
    const load = useCallback(async (): Promise<WeatherPlace | null> => {
        const { data, error } = await supabase.from('garden_settings').select('zip, lat, lon').eq('household_id', householdId).maybeSingle();
        if (error) throw error;
        if (!data) return null;
        return { zip: data.zip, lat: data.lat === null ? null : Number(data.lat), lon: data.lon === null ? null : Number(data.lon) };
    }, [householdId]);
    return useAsyncData(['weather-place', householdId], load, undefined, { staleTime: 5 * 60_000, enabled: !!householdId });
}

// ---------- Each person's own choice ----------

export type WeatherMode = 'household' | 'zip' | 'device';

export interface MyWeather {
    mode: WeatherMode;
    zip: string | null;
    lat: number | null;
    lon: number | null;
}

const HOUSEHOLD_WEATHER: MyWeather = { mode: 'household', zip: null, lat: null, lon: null };

async function fetchMyWeather(): Promise<MyWeather> {
    // Row-level security returns only your own row
    const { data, error } = await supabase.from('person_weather').select('mode, zip, lat, lon').maybeSingle();
    if (error) throw error;
    if (!data) return HOUSEHOLD_WEATHER;
    return {
        mode: data.mode as WeatherMode,
        zip: data.zip,
        lat: data.lat === null ? null : Number(data.lat),
        lon: data.lon === null ? null : Number(data.lon),
    };
}

/** Where the signed-in person's weather comes from (the household's place when they haven't chosen). */
export function useMyWeather() {
    return useAsyncData(['my-weather'], fetchMyWeather, undefined, { staleTime: 5 * 60_000 });
}

export async function saveMyWeather(choice: MyWeather): Promise<void> {
    const { data: auth } = await supabase.auth.getSession();
    const userId = auth.session?.user.id;
    if (!userId) throw new Error('Please sign in again.');
    const { error } = await supabase.from('person_weather').upsert({
        user_id: userId,
        mode: choice.mode,
        zip: choice.mode === 'zip' ? choice.zip : null,
        lat: choice.mode === 'zip' ? choice.lat : null,
        lon: choice.mode === 'zip' ? choice.lon : null,
        updated_at: new Date().toISOString(),
    });
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: ['my-weather'] });
}

/** This device's position, rounded to about a kilometre (enough for a forecast). Never stored. */
export function deviceLocation(): Promise<{ lat: number; lon: number }> {
    return new Promise((resolve, reject) => {
        if (!('geolocation' in navigator)) {
            reject(new Error("This browser can't share its location."));
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100 }),
            (err) =>
                reject(
                    new Error(
                        err.code === err.PERMISSION_DENIED
                            ? "Location is blocked for Veldrune. Allow it in this browser's site settings, or choose a ZIP code."
                            : "This device's location isn't available right now.",
                    ),
                ),
            { enableHighAccuracy: false, maximumAge: 30 * 60_000, timeout: 15_000 },
        );
    });
}

function useDeviceLocation(enabled: boolean) {
    return useAsyncData(['device-location'], deviceLocation, undefined, {
        enabled,
        staleTime: 30 * 60_000,
        refetchOnWindowFocus: false,
    });
}

export interface PersonalWeatherSpot {
    lat: number | null;
    lon: number | null;
    /** Where the spot came from, after any fallback. */
    source: WeatherMode;
    /** Why the chosen spot couldn't be used, when it fell back to the household's. */
    fallback: string | null;
    loading: boolean;
}

/** The spot for the signed-in person's own weather: their choice, else the household's place. */
export function usePersonalWeatherSpot(householdId: string): PersonalWeatherSpot {
    const mine = useMyWeather();
    const household = useWeatherPlace(householdId);
    const mode = mine.data?.mode ?? 'household';
    const device = useDeviceLocation(mode === 'device');
    const home = { lat: household.data?.lat ?? null, lon: household.data?.lon ?? null };
    const loading = (mine.loading && !mine.data) || (household.loading && !household.data);

    if (mode === 'zip' && mine.data?.lat != null && mine.data.lon != null) {
        return { lat: mine.data.lat, lon: mine.data.lon, source: 'zip', fallback: null, loading };
    }
    if (mode === 'device') {
        if (device.data) return { ...device.data, source: 'device', fallback: null, loading };
        if (device.loading) return { lat: null, lon: null, source: 'device', fallback: null, loading: true };
        return { ...home, source: 'household', fallback: device.error ?? "This device's location isn't available.", loading };
    }
    return { ...home, source: 'household', fallback: null, loading };
}
