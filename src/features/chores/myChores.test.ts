import { describe, expect, it } from 'vitest';
import type { ChoreAssignment } from './choreApi';
import { cardItems, petTasksForDay, type CardInput } from './myChores';
import type { OneOffChore } from './oneOffApi';
import type { Pet, PetLog, Routine } from '../pets/petsApi';

const ME = 'p1';
const ANA = 'p2';
const TODAY = '2026-12-02'; // a Wednesday

function assignment(id: string, person: string, due: string | null, status: ChoreAssignment['status'] = 'scheduled'): ChoreAssignment {
    return { id, schedule_id: 'sc', definition_id: `d-${id}`, person_id: person, due_on: due, status, done_at: null, done_by: null };
}

function oneOff(id: string, person: string, due: string, extra: Partial<OneOffChore> = {}): OneOffChore {
    return { id, title: `Pushed ${id}`, notes: null, assigned_to: person, due_on: due, status: 'open', created_by: ME, done_at: null, done_by: null, pet_routine_id: null, ...extra };
}

function routine(id: string, extra: Partial<Routine> = {}): Routine {
    return { id, pet_id: 'pet1', kind: 'feed', title: `Task ${id}`, detail: null, time_of_day: 'morning', frequency: 'daily', weekdays: null, sort_order: 1, active: true, pantry_item_id: null, pantry_amount: null, ...extra };
}

const REX: Pet = { id: 'pet1', name: 'Rex', species: 'dog', notes: null, owner_id: null };

function input(extra: Partial<CardInput>): CardInput {
    return { assignments: [], oneOffs: [], titles: new Map(), petTasks: [], me: ME, showAll: false, today: TODAY, until: '2026-12-08', ...extra };
}

describe('petTasksForDay', () => {
    it('keeps daily routines and weekly ones due that weekday, with their log and push', () => {
        const routines = [routine('a'), routine('b', { frequency: 'weekly', weekdays: [3] }), routine('c', { frequency: 'weekly', weekdays: [1] }), routine('d', { active: false })];
        const logs = [{ id: 'l1', routine_id: 'a' } as PetLog];
        const pushed = [oneOff('o1', ANA, TODAY, { pet_routine_id: 'b' })];
        const tasks = petTasksForDay(routines, [REX], logs, pushed, 3);
        expect(tasks.map((t) => t.routine.id)).toEqual(['a', 'b']);
        expect(tasks[0].log?.id).toBe('l1');
        expect(tasks[1].pushed?.id).toBe('o1');
        expect(tasks[0].pet?.name).toBe('Rex');
    });
});

describe('cardItems', () => {
    it('lists only your open chores for the week, overdue first', () => {
        const items = cardItems(
            input({
                assignments: [
                    assignment('a', ME, '2026-12-04'),
                    assignment('b', ME, '2026-12-01'),
                    assignment('c', ANA, TODAY),
                    assignment('d', ME, TODAY, 'done'),
                    assignment('e', ME, '2026-12-20'),
                    assignment('f', ME, null),
                ],
                titles: new Map([['d-a', 'Vacuum'], ['d-b', 'Dishes'], ['d-f', 'Windows']]),
            }),
        );
        expect(items.map((i) => i.title)).toEqual(['Dishes', 'Vacuum', 'Windows']);
        expect(items[0]).toMatchObject({ overdue: true, now: true });
        expect(items[1]).toMatchObject({ overdue: false, now: false });
    });

    it("shows everyone's chores when the Host asks", () => {
        const items = cardItems(input({ assignments: [assignment('a', ME, TODAY), assignment('c', ANA, TODAY)], showAll: true }));
        expect(items.map((i) => i.personId)).toEqual([ME, ANA]);
    });

    it('adds unclaimed pet tasks for today, but not ones done or pushed', () => {
        const tasks = petTasksForDay(
            [routine('a', { title: 'Breakfast' }), routine('b'), routine('c')],
            [REX],
            [{ id: 'l1', routine_id: 'b' } as PetLog],
            [oneOff('o1', ANA, TODAY, { pet_routine_id: 'c' })],
            3,
        );
        const items = cardItems(input({ petTasks: tasks }));
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ kind: 'pet', title: 'Rex: Breakfast', personId: null, now: true });
    });

    it('includes pet tasks pushed to you as your chores', () => {
        const items = cardItems(input({ oneOffs: [oneOff('o1', ME, TODAY, { title: 'Pet: Litter', pet_routine_id: 'r' }), oneOff('o2', ANA, TODAY)] }));
        expect(items.map((i) => i.title)).toEqual(['Pet: Litter']);
    });

    it('lists a day in the order of the day: morning, midday, any time, evening, night', () => {
        const routines = [
            routine('eve', { title: 'Dinner', time_of_day: 'evening', sort_order: 1 }),
            routine('morn', { title: 'Breakfast', time_of_day: 'morning', sort_order: 2 }),
            routine('night', { title: 'Last walk', time_of_day: 'night', sort_order: 3 }),
            routine('pushed', { title: 'Litter', time_of_day: 'midday', sort_order: 4 }),
        ];
        const tasks = petTasksForDay(routines, [REX], [], [], 3);
        expect(tasks.map((t) => t.routine.id)).toEqual(['morn', 'pushed', 'eve', 'night']);

        const items = cardItems(
            input({
                petTasks: tasks.filter((t) => t.routine.id !== 'pushed'),
                assignments: [assignment('a', ME, TODAY), assignment('late', ME, '2026-12-01')],
                titles: new Map([['d-a', 'Wash dishes'], ['d-late', 'Trash']]),
                oneOffs: [oneOff('o1', ME, TODAY, { title: 'Pet: Litter', pet_routine_id: 'pushed' })],
                routineTimes: new Map([['pushed', 'midday']]),
            }),
        );
        expect(items.map((i) => i.title)).toEqual(['Trash', 'Rex: Breakfast', 'Pet: Litter', 'Wash dishes', 'Rex: Dinner', 'Rex: Last walk']);
        expect(items.find((i) => i.title === 'Pet: Litter')?.timeOfDay).toBe('midday');
        expect(items.find((i) => i.title === 'Wash dishes')?.timeOfDay).toBeNull();
    });
});
