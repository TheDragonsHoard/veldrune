import { describe, expect, it } from 'vitest';
import {
    addDays,
    calendarLines,
    DEFAULT_SLOTS,
    mealsForDay,
    otherMeals,
    plannedFor,
    recipesToShop,
    slotsFromRows,
    weekDays,
    weekFromParam,
    weekLabel,
    weekStart,
    type PlannedMeal,
} from './mealMath';

function meal(id: string, day: string, mealName: PlannedMeal['meal'], recipe: string | null = null, created = '2026-12-01T10:00:00Z'): PlannedMeal {
    return { id, day, meal: mealName, recipe_id: recipe, title: id, notes: null, created_at: created };
}

describe('weeks', () => {
    it('start on Sunday, like the calendar', () => {
        expect(weekStart('2026-12-02')).toBe('2026-11-29'); // Wednesday
        expect(weekStart('2026-11-29')).toBe('2026-11-29');
        expect(weekDays('2026-11-29')).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    });

    it('cross months and years', () => {
        expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
        expect(weekStart('2027-01-01')).toBe('2026-12-27');
    });

    it('read ?week= safely', () => {
        expect(weekFromParam('2026-12-09', '2026-12-02')).toBe('2026-12-06');
        expect(weekFromParam('nonsense', '2026-12-02')).toBe('2026-11-29');
        expect(weekFromParam(null, '2026-12-02')).toBe('2026-11-29');
    });

    it('label the week', () => {
        expect(weekLabel('2026-11-29')).toBe('Nov 29 – Dec 5');
    });
});

describe('slots', () => {
    it('default to dinner every day', () => {
        expect(slotsFromRows([])).toEqual(DEFAULT_SLOTS);
    });

    it('use what the household chose', () => {
        const slots = slotsFromRows([{ meal: 'dinner', weekdays: [1, 2, 3, 4, 5] }, { meal: 'lunch', weekdays: [6, 0] }]);
        expect(slots.lunch).toEqual([0, 6]);
        expect(slots.breakfast).toEqual([]);
        expect(mealsForDay('2026-11-29', slots, [])).toEqual(['lunch']); // Sunday
        expect(mealsForDay('2026-12-02', slots, [])).toEqual(['dinner']); // Wednesday
    });

    it('show an extra meal once something is planned for it', () => {
        const slots = slotsFromRows([{ meal: 'dinner', weekdays: [3] }]);
        const planned = [meal('Pancakes', '2026-12-02', 'breakfast')];
        const shown = mealsForDay('2026-12-02', slots, planned);
        expect(shown).toEqual(['breakfast', 'dinner']);
        expect(otherMeals(shown)).toEqual(['lunch', 'snack']);
    });
});

describe('planned meals', () => {
    const planned = [
        meal('Salad', '2026-12-02', 'dinner', 'r2', '2026-12-01T12:00:00Z'),
        meal('Tacos', '2026-12-02', 'dinner', 'r1', '2026-12-01T09:00:00Z'),
        meal('Eggs', '2026-12-02', 'breakfast', 'r3'),
        meal('Tacos again', '2026-12-04', 'dinner', 'r1'),
        meal('Takeout', '2026-12-03', 'dinner'),
        meal('Old soup', '2026-11-30', 'dinner', 'r4'),
    ];

    it('list a slot oldest first', () => {
        expect(plannedFor(planned, '2026-12-02', 'dinner').map((p) => p.title)).toEqual(['Tacos', 'Salad']);
    });

    it('shop for each recipe from today on, once, and not for notes', () => {
        expect(recipesToShop(planned, '2026-12-02')).toEqual(['r2', 'r1', 'r3']);
    });

    it('give the calendar lines in meal order', () => {
        expect(calendarLines(planned, '2026-12-02').map((l) => `${l.meal}: ${l.item.title}`)).toEqual([
            'breakfast: Eggs',
            'dinner: Tacos',
            'dinner: Salad',
        ]);
    });
});
