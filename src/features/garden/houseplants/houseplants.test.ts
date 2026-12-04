import { describe, expect, it } from 'vitest';
import { CARE_GUIDES, GROUPS, guideFor, startingRoutines } from './houseplantCare';
import { describeEveryDays, dueText, dueToday, intervalFrom, nextAfter, plantName, type CareRoutine } from './houseplantMath';

const routine = (patch: Partial<CareRoutine>): CareRoutine => ({
    id: 'c1',
    plant_id: 'p1',
    kind: 'water',
    label: null,
    every_days: 7,
    winter_slower: true,
    next_due: '2026-12-04',
    assigned_to: null,
    notes: null,
    active: true,
    ...patch,
});

describe('the care guide', () => {
    it('matches by species, then genus, then family', () => {
        expect(guideFor([{ rank: 'genus', name: 'Dracaena' }, { rank: 'species', name: 'Dracaena trifasciata' }])?.key).toBe('snake-plant');
        expect(guideFor([{ rank: 'genus', name: 'Dracaena' }, { rank: 'species', name: 'Dracaena marginata' }])?.key).toBe('dracaena');
        expect(guideFor([{ rank: 'family', name: 'Orchidaceae' }, { rank: 'genus', name: 'Cattleya' }, { rank: 'species', name: 'Cattleya dowiana' }])?.key).toBe('cattleya');
        expect(guideFor([{ rank: 'family', name: 'Cactaceae' }, { rank: 'genus', name: 'Lophophora' }])?.key).toBe('desert-cactus');
        expect(guideFor([{ rank: 'family', name: 'Rosaceae' }, { rank: 'genus', name: 'Rosa' }])).toBeNull();
    });

    it('has unique keys, known groups, and no genus in two guides', () => {
        const keys = CARE_GUIDES.map((g) => g.key);
        expect(new Set(keys).size).toBe(keys.length);
        const genera = CARE_GUIDES.flatMap((g) => g.genera);
        expect(new Set(genera).size).toBe(genera.length);
        for (const g of CARE_GUIDES) {
            expect(GROUPS).toContain(g.group);
            expect(g.key).toMatch(/^[a-z][a-z-]{1,40}$/);
            expect(g.waterDays).toBeGreaterThan(0);
        }
    });

    it('starts routines from the guide', () => {
        const fern = startingRoutines(CARE_GUIDES.find((g) => g.key === 'boston-fern')!);
        expect(fern.map((r) => r.kind)).toEqual(['water', 'fertilize', 'mist', 'rotate', 'pests', 'repot']);
        expect(fern[0]).toEqual({ kind: 'water', everyDays: 3, winterSlower: true });
        const flytrap = startingRoutines(CARE_GUIDES.find((g) => g.key === 'venus-flytrap')!);
        expect(flytrap.map((r) => r.kind)).not.toContain('fertilize');
    });
});

describe('care dates', () => {
    it('slows down in winter for routines that ask, as the database does', () => {
        expect(intervalFrom(routine({}), '2026-12-04')).toBe(11);
        expect(intervalFrom(routine({}), '2026-06-04')).toBe(7);
        expect(intervalFrom(routine({ winter_slower: false }), '2026-12-04')).toBe(7);
        expect(nextAfter(routine({}), '2026-12-30')).toBe('2027-01-10');
    });

    it('lists late care first, for growing plants only', () => {
        const plants = [
            { id: 'p1', status: 'growing', name: 'Bea' },
            { id: 'p2', status: 'growing', name: 'Al' },
            { id: 'p3', status: 'gone', name: 'Old' },
        ];
        const list = dueToday(
            [
                routine({ id: 'a', plant_id: 'p1' }),
                routine({ id: 'b', plant_id: 'p2', next_due: '2026-12-01' }),
                routine({ id: 'c', plant_id: 'p3' }),
                routine({ id: 'd', plant_id: 'p1', next_due: '2026-12-05' }),
                routine({ id: 'e', plant_id: 'p2', active: false }),
            ],
            plants,
            '2026-12-04',
            (p) => p.name,
        );
        expect(list.map((x) => x.routine.id)).toEqual(['b', 'a']);
        expect(list[0].late).toBe(3);
    });

    it('reads naturally', () => {
        expect(describeEveryDays(7)).toBe('Every week');
        expect(describeEveryDays(730)).toBe('Every 2 years');
        expect(describeEveryDays(30)).toBe('Every month');
        expect(describeEveryDays(10)).toBe('Every 10 days');
        expect(dueText('2026-12-02', '2026-12-04')).toBe('2 days late');
        expect(dueText('2026-12-04', '2026-12-04')).toBe('Today');
        expect(plantName({ nickname: null, common_name: null, scientific_name: 'Cattleya dowiana' })).toBe('Cattleya dowiana');
    });
});
