/*
  Reading the National Weather Service forecast for the overview's Today card
  (and the garden's frost check), with no app imports so tests load it.
*/

/** One forecast period ("This Afternoon", "Tonight", "Saturday"). */
export interface WeatherPeriod {
    name: string;
    startTime: string;
    endTime?: string;
    isDaytime: boolean;
    temperature: number;
    temperatureUnit: string;
    shortForecast?: string;
    detailedForecast?: string;
    windSpeed?: string;
    windDirection?: string;
    probabilityOfPrecipitation?: { value: number | null } | null;
}

export type WeatherKind = 'storm' | 'snow' | 'ice' | 'rain' | 'fog' | 'wind' | 'cloud' | 'partly' | 'clear';

/** The kind of weather, for its icon, from the forecast's words. */
export function weatherKind(text: string | undefined): WeatherKind {
    const t = (text ?? '').toLowerCase();
    if (/thunder|t-storm|tstorm/.test(t)) return 'storm';
    if (/freezing|sleet|ice/.test(t)) return 'ice';
    if (/snow|flurr|blizzard/.test(t)) return 'snow';
    if (/rain|shower|drizzle/.test(t)) return 'rain';
    if (/fog|haze|smoke|mist/.test(t)) return 'fog';
    if (/wind|breezy|blustery/.test(t)) return 'wind';
    if (/partly|mostly sunny|mostly clear/.test(t)) return 'partly';
    if (/cloud|overcast/.test(t)) return 'cloud';
    return 'clear';
}

function localDay(iso: string): string {
    // NWS times carry the forecast office's offset ("2026-12-04T06:00:00-06:00"); the date part is local there
    return iso.slice(0, 10);
}

/** °F whatever unit the forecast came in. */
export function fahrenheit(p: WeatherPeriod): number {
    return p.temperatureUnit === 'C' ? Math.round((p.temperature * 9) / 5 + 32) : p.temperature;
}

export interface TodayWeather {
    /** Today's daytime period, unless the day is already over. */
    day: WeatherPeriod | null;
    /** Tonight. */
    night: WeatherPeriod | null;
    /** The highest chance of rain or snow today and tonight, in percent. */
    chance: number | null;
}

/** Today and tonight from the forecast, given today's date (YYYY-MM-DD, local). */
export function todayWeather(periods: WeatherPeriod[], today: string): TodayWeather {
    const first = periods[0];
    if (!first) return { day: null, night: null, chance: null };
    const day = first.isDaytime && localDay(first.startTime) === today ? first : null;
    const night = (day ? periods[1] : first.isDaytime ? null : first) ?? null;
    const chances = [day, night]
        .map((p) => p?.probabilityOfPrecipitation?.value)
        .filter((v): v is number => typeof v === 'number');
    return { day, night: night && !night.isDaytime ? night : null, chance: chances.length ? Math.max(...chances) : null };
}
