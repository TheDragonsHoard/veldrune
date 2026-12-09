import { describe, expect, it } from 'vitest';
import {
    describeSet,
    formatMinutes,
    formatVolume,
    formatWeight,
    goalProgress,
    goalState,
    kgToLb,
    latestValue,
    lbToKg,
    routineDays,
    sessionVolume,
    setVolume,
    shiftDay,
    weekStart,
    weeklySeries,
} from './workoutMath';

describe('volume', () => {
    it('is sets × reps × weight', () => {
        expect(setVolume({ sets: 3, reps: 8, weightKg: 20 })).toBe(480);
    });

    it('counts nothing for bodyweight work, rather than guessing a weight', () => {
        expect(setVolume({ sets: 3, reps: 10, weightKg: null })).toBe(0);
        expect(setVolume({ sets: 0, reps: 10, weightKg: 20 })).toBe(0);
    });

    it('adds a session up', () => {
        expect(
            sessionVolume([
                { sets: 3, reps: 8, weightKg: 20 },
                { sets: 2, reps: 12, weightKg: 10 },
            ]),
        ).toBe(720);
    });

    it('writes a figure, or an honest dash', () => {
        expect(formatVolume(1240)).toBe('1,240 kg');
        expect(formatVolume(0)).toBe('—');
    });
});

describe('minutes and units', () => {
    it('writes 45 min and 1 h 10 min', () => {
        expect(formatMinutes(45)).toBe('45 min');
        expect(formatMinutes(70)).toBe('1 h 10 min');
        expect(formatMinutes(120)).toBe('2 h');
        expect(formatMinutes(null)).toBe('—');
    });

    it('converts pounds both ways', () => {
        expect(lbToKg(100)).toBe(45.4);
        expect(kgToLb(45.4)).toBe(100.1);
        expect(formatWeight(45.4, 'imperial')).toBe('100 lb');
        expect(formatWeight(70, 'metric')).toBe('70 kg');
        expect(formatWeight(null, 'metric')).toBe('—');
    });
});

describe('weeks', () => {
    it('starts on Sunday', () => {
        expect(weekStart('2026-12-09')).toBe('2026-12-06');
        expect(shiftDay('2026-12-06', -7)).toBe('2026-11-29');
    });

    it('keeps empty weeks so a quiet stretch shows as a gap', () => {
        const series = weeklySeries(
            [
                { day: '2026-12-08', minutes: 45, volume: 1000 },
                { day: '2026-12-09', minutes: 30, volume: 500 },
                { day: '2026-11-25', minutes: 60, volume: 2000 },
            ],
            3,
            '2026-12-10',
        );
        expect(series.map((week) => week.start)).toEqual(['2026-11-22', '2026-11-29', '2026-12-06']);
        expect(series[2].sessions).toBe(2);
        expect(series[2].minutes).toBe(75);
        expect(series[2].volume).toBe(1500);
        expect(series[1].sessions).toBe(0);
        expect(series[0].volume).toBe(2000);
    });
});

describe('a goal', () => {
    it('is a share of the way from the start to the target', () => {
        expect(goalProgress(80, 78, 75)).toBe(40);
        expect(goalProgress(80, 75, 75)).toBe(100);
    });

    it('stops at 100 rather than promising more', () => {
        expect(goalProgress(80, 70, 75)).toBe(100);
        expect(goalProgress(80, 85, 75)).toBe(0);
    });

    it('says nothing when the numbers cannot', () => {
        expect(goalProgress(null, 78, 75)).toBeNull();
        expect(goalProgress(80, null, 75)).toBeNull();
        expect(goalProgress(80, 78, 80)).toBeNull();
    });

    it('describes where it stands', () => {
        expect(
            goalState({ start_value: 80, current_value: 78, target_value: 75, target_unit: 'kg' }),
        ).toBe('Now 78 kg of 75 kg');
        expect(
            goalState({ start_value: null, current_value: null, target_value: 30, target_unit: 'min' }),
        ).toBe('No progress logged yet');
    });
});

describe('the newest measurement', () => {
    it('is picked by day, whatever order the rows came in', () => {
        expect(latestValue([{ day: '2026-12-01' }, { day: '2026-12-08' }, { day: '2026-11-20' }])?.day).toBe('2026-12-08');
        expect(latestValue([])).toBeNull();
    });
});

describe('a routine', () => {
    const items = [
        { dayIndex: 1, position: 0, name: 'Row' },
        { dayIndex: 0, position: 1, name: 'Squat' },
        { dayIndex: 0, position: 0, name: 'Press' },
    ];

    it('groups by day, in order', () => {
        const days = routineDays(items);
        expect(days.map((day) => day.day)).toEqual([0, 1]);
        expect(days[0].items.map((item) => item.name)).toEqual(['Press', 'Squat']);
    });

    it('writes an exercise line', () => {
        expect(describeSet({ sets: 3, reps: 8, weightKg: 20, minutes: null })).toBe('3 × 8 at 20 kg');
        expect(describeSet({ sets: null, reps: null, weightKg: null, minutes: 20 })).toBe('20 min');
        expect(describeSet({ sets: null, reps: null, weightKg: null, minutes: null })).toBe('As you like');
    });
});
