import { describe, expect, it } from 'vitest';
import {
    CROPS,
    cropByKey,
    cropTasks,
    estimateFrostDates,
    expectedHarvest,
    frostNights,
    moonPhasesBetween,
    sunTimes,
    tasksBetween,
    tasksStartingBetween,
} from './gardenGuide';

const ZONE_7A = { lastSpring: '04-13', firstFall: '10-25' };

describe('frost dates', () => {
    it('come from the zone, the colder half later in spring and earlier in fall', () => {
        expect(estimateFrostDates('7')).toEqual({ lastSpring: '04-08', firstFall: '10-30' });
        expect(estimateFrostDates('7a')).toEqual(ZONE_7A);
        expect(estimateFrostDates('7b')).toEqual({ lastSpring: '04-03', firstFall: '11-04' });
        expect(estimateFrostDates('11a')).toBeNull();
        expect(estimateFrostDates('nonsense')).toBeNull();
    });
});

describe('crop jobs', () => {
    const tomato = cropByKey('tomato')!;

    it('count weeks from the frost dates', () => {
        expect(cropTasks(tomato, ZONE_7A, 2027)).toEqual([
            { cropKey: 'tomato', cropName: 'Tomatoes', kind: 'indoor', from: '2027-02-16', to: '2027-03-02' },
            { cropKey: 'tomato', cropName: 'Tomatoes', kind: 'transplant', from: '2027-04-20', to: '2027-05-04' },
        ]);
    });

    it('find what overlaps a month, including fall planting', () => {
        const march = tasksBetween([tomato, cropByKey('peas')!], ZONE_7A, '2027-03-01', '2027-03-31');
        // Both open Feb 16; starting seeds indoors comes before sowing outside
        expect(march.map((t) => `${t.cropKey}:${t.kind}`)).toEqual(['tomato:indoor', 'peas:sow']);
        const august = tasksBetween([cropByKey('broccoli')!], ZONE_7A, '2027-08-01', '2027-08-31');
        expect(august.map((t) => t.kind)).toEqual(['fall']);
    });

    it('reach across the new year', () => {
        // Onion seeds start 10-12 weeks before an April 13 frost: mid-January
        const january = tasksBetween([cropByKey('onion')!], ZONE_7A, '2026-12-28', '2027-01-31');
        expect(january.map((t) => `${t.kind} ${t.from}`)).toEqual(['indoor 2027-01-19']);
    });

    it('announce a job once, in the week it opens', () => {
        const week = tasksStartingBetween([tomato], ZONE_7A, '2027-02-14', '2027-02-20');
        expect(week.map((t) => t.kind)).toEqual(['indoor']);
        expect(tasksStartingBetween([tomato], ZONE_7A, '2027-02-21', '2027-02-27')).toEqual([]);
    });

    it('estimate harvest, adding the weeks indoors for seeds started inside', () => {
        expect(expectedHarvest(tomato, 'transplanted', '2027-04-25')).toEqual({ from: '2027-06-24', to: '2027-07-19' });
        // Started indoors at -7 weeks, set out at +2: 63 more days
        expect(expectedHarvest(tomato, 'seeded_indoors', '2027-02-23')).toEqual({ from: '2027-06-26', to: '2027-07-21' });
        expect(expectedHarvest(cropByKey('radish')!, 'direct_sown', '2027-03-20')).toEqual({ from: '2027-04-14', to: '2027-04-19' });
        // Blueberries planted spring 2027 bear in 2029, 8-14 weeks after the April 13 frost
        expect(expectedHarvest(cropByKey('blueberry')!, 'transplanted', '2027-03-20', ZONE_7A)).toEqual({ from: '2029-06-08', to: '2029-07-20' });
        expect(expectedHarvest(cropByKey('blueberry')!, 'transplanted', '2027-03-20')).toBeNull();
    });

    it('have a job for every crop, and harvest times that make sense', () => {
        for (const crop of CROPS) {
            expect(crop.indoor || crop.transplant || crop.sow || crop.plant || crop.fall, crop.key).toBeTruthy();
            // Annuals count days to harvest; perennials have a picking season
            expect(crop.days || crop.season, crop.key).toBeTruthy();
            if (crop.days) expect(crop.days[0]).toBeLessThanOrEqual(crop.days[1]);
            if (crop.zones) expect(crop.zones[0]).toBeLessThanOrEqual(crop.zones[1]);
        }
        expect(new Set(CROPS.map((c) => c.key)).size).toBe(CROPS.length);
    });
});

describe('moon', () => {
    it('finds the phases within a day of the real ones', () => {
        // January 2024: new moon Jan 11, full moon Jan 25 (UTC)
        const phases = moonPhasesBetween('2024-01-01', '2024-01-31');
        const day = (phase: string) => phases.find((p) => p.phase === phase)!.date;
        expect(Math.abs(Date.parse(day('new')) - Date.parse('2024-01-11'))).toBeLessThanOrEqual(86_400_000);
        expect(Math.abs(Date.parse(day('full')) - Date.parse('2024-01-25'))).toBeLessThanOrEqual(86_400_000);
        expect(phases.length).toBeGreaterThanOrEqual(4);
    });
});

describe('sun', () => {
    it('matches published sunrise and sunset within a few minutes', () => {
        // New York, June 21, 2026: about 5:25 and 20:31 Eastern Daylight Time (09:25 and 00:31 UTC)
        const nyc = sunTimes('2026-06-21', 40.7128, -74.006)!;
        const minutes = (d: Date) => d.getUTCHours() * 60 + d.getUTCMinutes();
        expect(Math.abs(minutes(nyc.sunrise) - (9 * 60 + 25))).toBeLessThanOrEqual(3);
        expect(Math.abs(minutes(nyc.sunset) - 31)).toBeLessThanOrEqual(3);
    });

    it("knows when the sun doesn't set", () => {
        expect(sunTimes('2026-06-21', 78.2, 15.6)).toBeNull();
    });
});

describe('frost in the forecast', () => {
    it('flags cold nights and frost wording, not days', () => {
        const nights = frostNights([
            { name: 'Tonight', startTime: '2027-04-10T18:00:00-05:00', isDaytime: false, temperature: 33, temperatureUnit: 'F' },
            { name: 'Sunday', startTime: '2027-04-11T06:00:00-05:00', isDaytime: true, temperature: 30, temperatureUnit: 'F' },
            { name: 'Sunday Night', startTime: '2027-04-11T18:00:00-05:00', isDaytime: false, temperature: 38, temperatureUnit: 'F', shortForecast: 'Patchy Frost' },
            { name: 'Monday Night', startTime: '2027-04-12T18:00:00-05:00', isDaytime: false, temperature: 45, temperatureUnit: 'F' },
        ]);
        expect(nights).toEqual([
            { name: 'Tonight', date: '2027-04-10', low: 33 },
            { name: 'Sunday Night', date: '2027-04-11', low: 38 },
        ]);
    });
});
