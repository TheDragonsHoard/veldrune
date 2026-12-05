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

/** The date part of an NWS time, which already carries the forecast office's offset. */
function datePart(iso: string): string {
    return iso.slice(0, 10);
}

/** °F whatever unit the forecast came in. */
export function fahrenheit(p: WeatherPeriod): number {
    return p.temperatureUnit === 'C' ? Math.round((p.temperature * 9) / 5 + 32) : p.temperature;
}

export interface ForecastDay {
    /** The day's local key, YYYY-MM-DD. */
    key: string;
    high: number | null;
    low: number | null;
    day: WeatherPeriod | null;
    night: WeatherPeriod | null;
    kind: WeatherKind;
    /** The highest chance of rain or snow that day, in percent. */
    chance: number | null;
    wind: string | null;
    /** The Weather Service's longer words for the day. */
    detail: string | null;
}

/**
 * The forecast by day, for the calendar's cells and the forecast page. The
 * Weather Service sends alternating day and night periods (up to seven days),
 * which are paired here; a first night on its own keeps a null high.
 */
export function dailyForecast(periods: WeatherPeriod[], maxDays = 10): ForecastDay[] {
    const days: ForecastDay[] = [];
    const byKey = new Map<string, ForecastDay>();

    for (const period of periods) {
        if (days.length >= maxDays && !byKey.has(datePart(period.startTime))) break;
        const key = datePart(period.startTime);
        let day = byKey.get(key);
        if (!day) {
            day = {
                key,
                high: null,
                low: null,
                day: null,
                night: null,
                kind: 'clear',
                chance: null,
                wind: null,
                detail: null,
            };
            byKey.set(key, day);
            days.push(day);
        }
        if (period.isDaytime) day.day = period;
        else day.night = period;
    }

    return days.map((day) => {
        const shown = day.day ?? day.night;
        const chances = [day.day, day.night]
            .map((period) => period?.probabilityOfPrecipitation?.value)
            .filter((value): value is number => typeof value === 'number');
        return {
            ...day,
            high: day.day ? fahrenheit(day.day) : null,
            low: day.night ? fahrenheit(day.night) : null,
            kind: weatherKind(shown?.shortForecast),
            chance: chances.length ? Math.max(...chances) : null,
            wind: day.day?.windSpeed ?? day.night?.windSpeed ?? null,
            detail: day.day?.detailedForecast ?? null,
        };
    });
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
    const day = first.isDaytime && datePart(first.startTime) === today ? first : null;
    const night = (day ? periods[1] : first.isDaytime ? null : first) ?? null;
    const chances = [day, night]
        .map((p) => p?.probabilityOfPrecipitation?.value)
        .filter((v): v is number => typeof v === 'number');
    return { day, night: night && !night.isDaytime ? night : null, chance: chances.length ? Math.max(...chances) : null };
}
