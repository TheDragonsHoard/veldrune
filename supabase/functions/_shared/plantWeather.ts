/*
  Houseplant weather warnings worth a phone notification (plant_weather_profile_phase54),
  sent by garden-check for households with houseplants and a garden ZIP. Only the
  big ones, so winter doesn't buzz every night: a hard freeze, the first cool night
  of autumn (for plants spending the summer outside) and a heat wave. The app shows
  fuller advice (src/features/houseplants/plantWeather.ts). No Deno-only code, so
  Vitest loads it.
*/

export interface ForecastPeriod {
    name: string;
    startTime: string;
    isDaytime: boolean;
    temperature: number;
    temperatureUnit?: string;
}

export interface PlantAlert {
    /** Saved in garden_alerts so each is sent once. */
    key: string;
    title: string;
    body: string;
}

/** At or below this, glass by a plant can freeze leaves. */
export const HARD_FREEZE_F = 20;
/** Tropical houseplants are hurt below about this. */
export const COOL_NIGHT_F = 50;
export const HEAT_WAVE_F = 95;

function fahrenheit(p: ForecastPeriod): number {
    return p.temperatureUnit === 'C' ? Math.round((p.temperature * 9) / 5 + 32) : p.temperature;
}

/** "tonight", "this afternoon", or "on Saturday Night". */
export function whenText(name: string): string {
    return /^(today|tonight|this )/i.test(name) ? name.toLowerCase() : `on ${name}`;
}

function list(names: string[]): string {
    if (names.length <= 1) return names[0] ?? '';
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The ISO week ("2026-W49") of a YYYY-MM-DD day, so a heat wave is announced once a week. */
export function isoWeek(day: string): string {
    const [y, m, d] = day.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    const weekday = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - weekday);
    const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
    const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);
    return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * The warnings for the next day and a half of forecast. `today` is the household's
 * date (YYYY-MM-DD); `plants` names a few of its houseplants for the message.
 */
export function plantAlerts(periods: ForecastPeriod[], today: string, plants: string[] = []): PlantAlert[] {
    const soon = periods.slice(0, 3);
    const alerts: PlantAlert[] = [];
    const some = plants.length ? ` (${list(plants.slice(0, 3))}${plants.length > 3 ? ' and the rest' : ''})` : '';

    const nights = soon.filter((p) => !p.isDaytime);
    const coldest = nights.reduce<ForecastPeriod | null>((min, p) => (!min || fahrenheit(p) < fahrenheit(min) ? p : min), null);
    if (coldest && fahrenheit(coldest) <= HARD_FREEZE_F) {
        alerts.push({
            key: `freeze-${coldest.startTime.slice(0, 10)}`,
            title: `Hard freeze ${whenText(coldest.name)} (${fahrenheit(coldest)}°F)`,
            body: `Move houseplants${some} back from windows and outside doors, and keep leaves off the cold glass.`,
        });
    }

    const month = Number(today.slice(5, 7));
    if (coldest && month >= 8 && month <= 11 && fahrenheit(coldest) <= COOL_NIGHT_F) {
        alerts.push({
            key: `autumn-${today.slice(0, 4)}`,
            title: `Nights are dropping to ${fahrenheit(coldest)}°F`,
            body: 'Bring in any houseplants spending the summer outside; most tropical plants are hurt below 50°F.',
        });
    }

    const hottest = soon.filter((p) => p.isDaytime).reduce<ForecastPeriod | null>((max, p) => (!max || fahrenheit(p) > fahrenheit(max) ? p : max), null);
    if (hottest && fahrenheit(hottest) >= HEAT_WAVE_F) {
        alerts.push({
            key: `heat-${isoWeek(hottest.startTime.slice(0, 10))}`,
            title: `Heat ahead: ${fahrenheit(hottest)}°F ${whenText(hottest.name)}`,
            body: `Pots dry out faster: check the soil of your houseplants${some} a day early, and pull them back from hot, sunny glass.`,
        });
    }
    return alerts;
}
