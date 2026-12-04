import { HARD_FREEZE_F, HEAT_WAVE_F, whenText } from '../../../supabase/functions/_shared/plantWeather';
import { fahrenheit, weatherKind, type WeatherPeriod } from '../weather/weatherMath';
import type { CareGuide } from './houseplantCare';

/*
  Weather-aware plant care (Dec 4, 2026): advice for the household's houseplants
  from the National Weather Service forecast at the household's place (the
  garden ZIP), using each plant's care guide (how cold it can take, how humid it
  likes it, how thirsty it is). Advice only: due dates don't move. The big
  warnings also reach phones through garden-check (_shared/plantWeather.ts).
  No database imports, so tests load it.
*/

export interface WeatherPlant {
    id: string;
    name: string;
    guide: CareGuide | null;
    /** Has a watering routine that's on. */
    waters: boolean;
}

export interface PlantTip {
    key: 'freeze' | 'outside' | 'heat' | 'dry-air' | 'grey' | 'rain';
    tone: 'warn' | 'info';
    title: string;
    body: string;
    /** The plants it's about. */
    plantIds: string[];
    plantNames: string[];
}

/** Freezing outside makes window glass cold enough to hurt leaves touching it. */
const FREEZING_F = 32;
/** Nights this cold mean the heating is on, and indoor air gets dry. */
const HEATING_NIGHT_F = 40;
const HOT_DAY_F = 90;
const GREY: ReadonlySet<string> = new Set(['cloud', 'rain', 'fog', 'storm', 'snow', 'ice']);
const LIKES_RAINWATER = /rain ?water|distilled/i;

function minOf(periods: WeatherPeriod[]): WeatherPeriod | null {
    return periods.reduce<WeatherPeriod | null>((min, p) => (!min || fahrenheit(p) < fahrenheit(min) ? p : min), null);
}

function maxOf(periods: WeatherPeriod[]): WeatherPeriod | null {
    return periods.reduce<WeatherPeriod | null>((max, p) => (!max || fahrenheit(p) > fahrenheit(max) ? p : max), null);
}

/** "Dowie", "Dowie and Fern", "Dowie, Fern and Ivy". */
export function namesText(names: string[]): string {
    if (names.length <= 1) return names[0] ?? '';
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function tip(key: PlantTip['key'], tone: PlantTip['tone'], title: string, body: string, plants: WeatherPlant[]): PlantTip {
    return { key, tone, title, body, plantIds: plants.map((p) => p.id), plantNames: plants.map((p) => p.name) };
}

/**
 * Advice for the next two days or so of forecast (its first four periods; the
 * grey-days check reads six). `today` is YYYY-MM-DD, local. Warnings come first.
 */
export function plantWeatherTips(periods: WeatherPeriod[], plants: WeatherPlant[], today: string): PlantTip[] {
    if (!plants.length || !periods.length) return [];
    const soon = periods.slice(0, 4);
    const nights = soon.filter((p) => !p.isDaytime);
    const days = soon.filter((p) => p.isDaytime);
    const coldest = minOf(nights);
    const hottest = maxOf(days);
    const low = coldest ? fahrenheit(coldest) : null;
    const high = hottest ? fahrenheit(hottest) : null;
    const month = Number(today.slice(5, 7));
    const tips: PlantTip[] = [];

    // Cold glass: anything tender (or not in the guide) by a window
    if (coldest && low !== null && low <= FREEZING_F) {
        const tender = plants.filter((p) => !p.guide || p.guide.minTemp >= 45);
        if (tender.length) {
            tips.push(
                tip(
                    'freeze',
                    'warn',
                    `${low <= HARD_FREEZE_F ? 'Hard freeze' : 'Freezing'} ${whenText(coldest.name)}: ${low}°F`,
                    'Window glass gets far colder than the room. Move these back from windows and outside doors, and keep leaves off the glass.',
                    tender,
                ),
            );
        }
    }

    // Plants spending the warm months outside: too cold tonight for them
    if (coldest && low !== null && month >= 4 && month <= 11) {
        const tooCold = plants.filter((p) => p.guide && low < p.guide.minTemp);
        if (tooCold.length) {
            const warmest = Math.max(...tooCold.map((p) => p.guide!.minTemp));
            tips.push(
                tip(
                    'outside',
                    low <= 45 ? 'warn' : 'info',
                    `Too cold outside ${whenText(coldest.name)}: ${low}°F`,
                    `If any of these are out on a porch or patio, bring them in; they want it above ${warmest}°F.`,
                    tooCold,
                ),
            );
        }
    }

    // Heat: soil dries faster
    if (hottest && high !== null && high >= HOT_DAY_F) {
        const thirsty = plants.filter((p) => p.waters && (!p.guide || p.guide.waterDays <= 10));
        if (thirsty.length) {
            tips.push(
                tip(
                    'heat',
                    high >= HEAT_WAVE_F ? 'warn' : 'info',
                    `Hot ${whenText(hottest.name)}: up to ${high}°F`,
                    'Pots dry out faster in the heat. Check the soil of these a day or two before they are due, and pull them back from hot, sunny glass.',
                    thirsty,
                ),
            );
        }
    }

    // Heating season: dry indoor air for the humidity lovers
    if (low !== null && (low <= HEATING_NIGHT_F || month === 12 || month <= 2)) {
        const humid = plants.filter((p) => p.guide?.humidity === 'high');
        if (humid.length) {
            tips.push(
                tip(
                    'dry-air',
                    'info',
                    'The heating dries the air',
                    'These like humid air. Group them together, stand them on a tray of wet pebbles or run a humidifier, and keep them away from heating vents.',
                    humid,
                ),
            );
        }
    }

    // A grey spell: plants drink less in dim light
    const lightDays = periods.slice(0, 6).filter((p) => p.isDaytime);
    const greyDays = lightDays.filter((p) => GREY.has(weatherKind(p.shortForecast)));
    if (greyDays.length >= 2 && greyDays.length >= lightDays.length - 1) {
        const watered = plants.filter((p) => p.waters);
        if (watered.length) {
            tips.push(
                tip(
                    'grey',
                    'info',
                    'Grey days ahead',
                    'Plants use less water in dim light. Check the soil before watering on schedule; it may be fine to wait a day or two.',
                    watered,
                ),
            );
        }
    }

    // Rain: free rainwater for the plants that dislike tap water
    const rainy = soon.find((p) => (p.probabilityOfPrecipitation?.value ?? 0) >= 60 && weatherKind(p.shortForecast) !== 'snow');
    if (rainy) {
        const fussy = plants.filter((p) => p.guide && LIKES_RAINWATER.test(p.guide.water));
        if (fussy.length) {
            tips.push(
                tip(
                    'rain',
                    'info',
                    `Rain ${whenText(rainy.name)}`,
                    "Set out a clean bucket: rainwater suits these, which don't like the minerals in tap water.",
                    fussy,
                ),
            );
        }
    }

    return tips.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'warn' ? -1 : 1));
}
