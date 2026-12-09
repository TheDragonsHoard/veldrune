import { describe, expect, it } from 'vitest';
import {
    clampDays,
    focusesForDays,
    planWeek,
    type ExerciseCandidate,
    type PlanInput,
} from './workoutPlan.ts';

const ex = (id: string, name: string, equipment: string | null, difficulty: string | null): ExerciseCandidate => ({
    id,
    slug: id,
    name,
    equipment,
    difficulty,
    primaryGroups: [],
});

const pool: Record<string, ExerciseCandidate[]> = {
    legs: [ex('squat', 'Squat', 'Barbell', 'Intermediate'), ex('lunge', 'Lunge', 'Bodyweight', 'Beginner'), ex('leg-press', 'Leg press', 'Machine', 'Beginner')],
    chest: [ex('bench', 'Bench press', 'Barbell', 'Intermediate'), ex('pushup', 'Push-up', 'Bodyweight', 'Beginner')],
    back: [ex('row', 'Row', 'Dumbbell', 'Beginner'), ex('pullup', 'Pull-up', 'PullUpBar', 'Advanced')],
    shoulders: [ex('press', 'Shoulder press', 'Dumbbell', 'Beginner')],
    arms: [ex('curl', 'Curl', 'Dumbbell', 'Beginner')],
    core: [ex('plank', 'Plank', 'Bodyweight', 'Beginner')],
    cardio: [ex('run', 'Easy run', 'Bodyweight', 'Beginner')],
    mobility: [ex('hip', 'Hip opener', 'Bodyweight', 'Beginner')],
    full_body: [ex('clean', 'Clean', 'Barbell', 'Advanced')],
};

const base: PlanInput = {
    goal: 'build_strength',
    experience: 'intermediate',
    equipment: ['Barbell', 'Dumbbell', 'Machine'],
    minutes: 45,
    daysPerWeek: 3,
};

describe('the shape of the week', () => {
    it('gives one day per day asked for, named for its split', () => {
        const plan = planWeek(base, pool);
        expect(plan.days.map((d) => d.name)).toEqual(['Full body A', 'Full body B', 'Full body C']);
    });

    it('holds to six days, and says the seventh is for resting', () => {
        const plan = planWeek({ ...base, daysPerWeek: 9 }, pool);
        expect(plan.days).toHaveLength(6);
        expect(plan.note).toMatch(/rest day/);
        expect(clampDays(0)).toBe(1);
    });

    it('gives an upper and a lower day when there are four', () => {
        const plan = planWeek({ ...base, daysPerWeek: 4 }, pool);
        expect(plan.days.map((d) => d.name)).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B']);
    });

    it('names every focus it needs, once', () => {
        expect(focusesForDays(3, 'build_strength')).toEqual([
            'legs',
            'chest',
            'back',
            'shoulders',
            'arms',
            'core',
            'mobility',
        ]);
    });

    it('asks for a cardio pool only for the goals that want one', () => {
        expect(focusesForDays(3, 'build_strength')).not.toContain('cardio');
        expect(focusesForDays(3, 'lose_weight')).toContain('cardio');
    });
});

describe('what a goal means for a set', () => {
    it('gives strength long rests and fewer reps', () => {
        const plan = planWeek(base, pool);
        const item = plan.days[0].items[0];
        expect(item.sets).toBe(3);
        expect(item.reps).toBe(8);
        expect(item.restSeconds).toBe(90);
    });

    it('gives endurance more reps and short rests', () => {
        const plan = planWeek({ ...base, goal: 'improve_endurance' }, pool);
        const item = plan.days[0].items[0];
        expect(item.reps).toBe(15);
        expect(item.restSeconds).toBe(30);
    });

    it('starts a beginner on fewer sets, and gives an advanced lifter one more', () => {
        const beginner = planWeek({ ...base, experience: 'beginner' }, pool).days[0].items[0];
        const advanced = planWeek({ ...base, experience: 'advanced' }, pool).days[0].items[0];
        expect(beginner.sets).toBe(2);
        expect(advanced.sets).toBe(4);
    });
});

describe('choosing exercises', () => {
    it('leaves out what they cannot do with the equipment they have', () => {
        const plan = planWeek({ ...base, equipment: ['Dumbbell'] }, pool);
        const names = plan.days.flatMap((d) => d.items.map((i) => i.name));
        expect(names).not.toContain('Squat');
        expect(names).not.toContain('Bench press');
        expect(names).toContain('Row');
    });

    it('keeps a beginner to beginner movements when it can', () => {
        const plan = planWeek({ ...base, experience: 'beginner' }, pool);
        const names = plan.days.flatMap((d) => d.items.map((i) => i.name));
        expect(names).not.toContain('Pull-up');
        expect(names).toContain('Push-up');
    });

    it('never repeats the same exercise in one session', () => {
        const plan = planWeek(base, pool);
        for (const day of plan.days) {
            const ids = day.items.map((i) => i.exerciseId);
            expect(new Set(ids).size).toBe(ids.length);
        }
    });

    it('falls back to the wider pool rather than leaving a gap, and says so', () => {
        const plan = planWeek({ ...base, equipment: ['Barbell'] }, { legs: [ex('squat', 'Squat', 'Barbell', 'Advanced')] });
        expect(plan.note).toMatch(/step above or below your level/);
    });

    it('says plainly when a focus has nothing at all', () => {
        const plan = planWeek({ ...base, daysPerWeek: 1 }, { legs: pool.legs, chest: [], back: [], core: [] });
        expect(plan.note).toMatch(/No exercise in the library matched/);
        expect(plan.days[0].items.every((i) => i.name !== 'Bench press')).toBe(true);
    });

    it('times a cardio finisher and a cool-down instead of counting reps', () => {
        const plan = planWeek({ ...base, goal: 'lose_weight', daysPerWeek: 1 }, pool);
        const timed = plan.days[0].items.filter((i) => i.reps === null);
        expect(timed.map((i) => i.durationSeconds)).toEqual([600, 300]);
        expect(timed.every((i) => i.sets === 1)).toBe(true);
    });
});

describe('the reasons it gives a person', () => {
    it('says the days, the goal, the equipment and anything about their diet', () => {
        const plan = planWeek({ ...base, dietNotes: ['About 120 g of protein a day: enough for a strength goal.'] }, pool);
        expect(plan.reasons[0]).toBe('3 days a week, about 45 minutes a session.');
        expect(plan.reasons.join(' ')).toMatch(/Using barbell/);
        expect(plan.reasons.join(' ')).toMatch(/protein a day/);
    });

    it('says bodyweight only when nothing else is ticked', () => {
        const plan = planWeek({ ...base, equipment: [] }, pool);
        expect(plan.reasons.join(' ')).toMatch(/Bodyweight only/);
    });
});
