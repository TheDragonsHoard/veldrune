import { describe, expect, it } from 'vitest';
import { fahrenheit, todayWeather, weatherKind, type WeatherPeriod } from './weatherMath';

const period = (name: string, startTime: string, isDaytime: boolean, temperature: number, shortForecast: string, chance: number | null = null): WeatherPeriod => ({
    name,
    startTime,
    isDaytime,
    temperature,
    temperatureUnit: 'F',
    shortForecast,
    probabilityOfPrecipitation: { value: chance },
});

describe('weather', () => {
    it('reads the kind of weather from the words', () => {
        expect(weatherKind('Chance Showers And Thunderstorms')).toBe('storm');
        expect(weatherKind('Light Snow Likely')).toBe('snow');
        expect(weatherKind('Freezing Rain')).toBe('ice');
        expect(weatherKind('Rain Showers')).toBe('rain');
        expect(weatherKind('Patchy Fog')).toBe('fog');
        expect(weatherKind('Partly Cloudy')).toBe('partly');
        expect(weatherKind('Mostly Cloudy')).toBe('cloud');
        expect(weatherKind('Sunny')).toBe('clear');
    });

    it('takes today and tonight during the day', () => {
        const periods = [
            period('Today', '2026-12-04T06:00:00-06:00', true, 52, 'Sunny', 10),
            period('Tonight', '2026-12-04T18:00:00-06:00', false, 31, 'Clear', 30),
            period('Saturday', '2026-12-05T06:00:00-06:00', true, 55, 'Sunny'),
        ];
        const w = todayWeather(periods, '2026-12-04');
        expect(w.day?.temperature).toBe(52);
        expect(w.night?.temperature).toBe(31);
        expect(w.chance).toBe(30);
    });

    it('takes only tonight once the day is over', () => {
        const periods = [period('Tonight', '2026-12-04T18:00:00-06:00', false, 31, 'Clear'), period('Saturday', '2026-12-05T06:00:00-06:00', true, 55, 'Sunny')];
        const w = todayWeather(periods, '2026-12-04');
        expect(w.day).toBeNull();
        expect(w.night?.name).toBe('Tonight');
        expect(w.chance).toBeNull();
        expect(todayWeather([], '2026-12-04').day).toBeNull();
    });

    it('converts Celsius', () => {
        expect(fahrenheit({ ...period('x', '', true, 0, ''), temperatureUnit: 'C' })).toBe(32);
    });
});
