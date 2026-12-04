import { useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import type { WeatherPeriod } from './weatherMath';

/*
  The National Weather Service forecast (free, no key, US only; the browser
  asks it directly and only the coordinates are sent). The place is the one
  the Host set for the garden (garden_settings, from its ZIP). The overview's
  Today card and the garden's frost forecast share one cached copy.
*/

async function fetchForecast(lat: number, lon: number): Promise<WeatherPeriod[]> {
    const point = await fetch(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`, { signal: AbortSignal.timeout(10_000) });
    if (!point.ok) throw new Error("The Weather Service couldn't be reached.");
    const url = ((await point.json()) as { properties?: { forecast?: string } }).properties?.forecast;
    if (!url) return [];
    const forecast = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!forecast.ok) throw new Error("The forecast isn't available right now.");
    return ((await forecast.json()) as { properties?: { periods?: WeatherPeriod[] } }).properties?.periods ?? [];
}

const NO_PERIODS: WeatherPeriod[] = [];

export function useForecast(lat: number | null, lon: number | null) {
    const load = useCallback(() => (lat === null || lon === null ? Promise.resolve(NO_PERIODS) : fetchForecast(lat, lon)), [lat, lon]);
    // The Weather Service updates hourly; no need to ask more often
    const query = useAsyncData(['weather', lat, lon], load, undefined, {
        staleTime: 60 * 60_000,
        refetchOnWindowFocus: false,
        enabled: lat !== null && lon !== null,
    });
    return { periods: query.data ?? NO_PERIODS, loading: query.loading, error: query.error };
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
    return useAsyncData(['weather-place', householdId], load, undefined, { staleTime: 5 * 60_000 });
}
