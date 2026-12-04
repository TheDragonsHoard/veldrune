import { describe, expect, it } from 'vitest';
import { isoWeek, plantAlerts } from '../../../supabase/functions/_shared/plantWeather';
import type { WeatherPeriod } from '../weather/weatherMath';
import { careGuide } from './houseplantCare';
import { plantWeatherTips, type WeatherPlant } from './plantWeather';

function period(name: string, day: string, isDaytime: boolean, temperature: number, shortForecast = 'Sunny', rain: number | null = null): WeatherPeriod {
    return {
        name,
        startTime: `${day}T${isDaytime ? '06' : '18'}:00:00-06:00`,
        isDaytime,
        temperature,
        temperatureUnit: 'F',
        shortForecast,
        probabilityOfPrecipitation: { value: rain },
    };
}

const orchid: WeatherPlant = { id: 'a', name: 'Dowie', guide: careGuide('cattleya'), waters: true };
const monstera: WeatherPlant = { id: 'b', name: 'Monstera', guide: careGuide('monstera'), waters: true };
const cactus: WeatherPlant = { id: 'c', name: 'Spike', guide: { ...careGuide('monstera')!, minTemp: 35, humidity: 'low', waterDays: 21 }, waters: true };
const flytrap: WeatherPlant = { id: 'd', name: 'Snappy', guide: careGuide('venus-flytrap'), waters: true };

describe('plantWeatherTips', () => {
    it('warns about cold glass on a freezing night, for tender plants only', () => {
        const tips = plantWeatherTips([period('Today', '2026-12-04', true, 40), period('Tonight', '2026-12-04', false, 18)], [orchid, cactus], '2026-12-04');
        const freeze = tips.find((t) => t.key === 'freeze')!;
        expect(freeze.title).toBe('Hard freeze tonight: 18°F');
        expect(freeze.plantNames).toEqual(['Dowie']);
        expect(tips[0].tone).toBe('warn');
    });

    it('says when it is too cold for plants summering outside', () => {
        const tips = plantWeatherTips([period('Tonight', '2026-10-10', false, 52)], [orchid, monstera, cactus], '2026-10-10');
        const outside = tips.find((t) => t.key === 'outside')!;
        expect(outside.plantNames).toEqual(['Dowie', 'Monstera']);
        expect(outside.body).toContain('above 60°F');
        expect(outside.tone).toBe('info');
    });

    it('flags heat for thirsty plants, and not for a cactus', () => {
        const tips = plantWeatherTips(
            [period('Saturday', '2026-07-11', true, 97), period('Saturday Night', '2026-07-11', false, 75)],
            [monstera, cactus],
            '2026-07-10',
        );
        const heat = tips.find((t) => t.key === 'heat')!;
        expect(heat.title).toBe('Hot on Saturday: up to 97°F');
        expect(heat.tone).toBe('warn');
        expect(heat.plantNames).toEqual(['Monstera']);
    });

    it('suggests humidity for humid-loving plants when the heating is on', () => {
        const tips = plantWeatherTips([period('Tonight', '2026-11-04', false, 38)], [orchid, cactus], '2026-11-04');
        expect(tips.find((t) => t.key === 'dry-air')?.plantNames).toEqual(['Dowie']);
    });

    it('notices a grey spell', () => {
        const periods = [
            period('Today', '2026-05-04', true, 70, 'Cloudy'),
            period('Tonight', '2026-05-04', false, 62),
            period('Tuesday', '2026-05-05', true, 70, 'Rain Showers'),
            period('Tuesday Night', '2026-05-05', false, 62),
            period('Wednesday', '2026-05-06', true, 70, 'Mostly Cloudy'),
        ];
        expect(plantWeatherTips(periods, [monstera], '2026-05-04').map((t) => t.key)).toContain('grey');
        const sunny = periods.map((p) => ({ ...p, shortForecast: 'Sunny' }));
        expect(plantWeatherTips(sunny, [monstera], '2026-05-04').map((t) => t.key)).not.toContain('grey');
    });

    it('suggests rainwater for plants that dislike tap water', () => {
        const tips = plantWeatherTips([period('Today', '2026-05-04', true, 70, 'Showers', 80)], [flytrap, monstera], '2026-05-04');
        expect(tips.find((t) => t.key === 'rain')?.plantNames).toEqual(['Snappy']);
    });

    it('says nothing on a mild day', () => {
        const periods = [period('Today', '2026-05-04', true, 72), period('Tonight', '2026-05-04', false, 64)];
        expect(plantWeatherTips(periods, [orchid, monstera], '2026-05-04')).toEqual([]);
    });
});

describe('plantAlerts (phones)', () => {
    it('sends a hard freeze, not every cold night', () => {
        expect(plantAlerts([period('Tonight', '2026-01-10', false, 25)], '2026-01-10')).toEqual([]);
        const [alert] = plantAlerts([period('Tonight', '2026-01-10', false, 12)], '2026-01-10', ['Dowie']);
        expect(alert.key).toBe('freeze-2026-01-10');
        expect(alert.body).toContain('(Dowie)');
    });

    it('sends the first cool night of autumn once a year', () => {
        const [alert] = plantAlerts([period('Tonight', '2026-09-20', false, 48)], '2026-09-20');
        expect(alert.key).toBe('autumn-2026');
        expect(plantAlerts([period('Tonight', '2026-05-20', false, 48)], '2026-05-20')).toEqual([]);
    });

    it('sends a heat wave once a week', () => {
        const [alert] = plantAlerts([period('Today', '2026-07-08', true, 99)], '2026-07-08');
        expect(alert.key).toBe('heat-2026-W28');
        expect(alert.title).toBe('Heat ahead: 99°F today');
    });

    it('numbers ISO weeks', () => {
        expect(isoWeek('2026-01-01')).toBe('2026-W01');
        expect(isoWeek('2027-01-01')).toBe('2026-W53');
    });
});
