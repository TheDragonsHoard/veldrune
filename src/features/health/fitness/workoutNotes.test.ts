import { describe, expect, it } from 'vitest';
import { clearanceLine, proteinLine, workoutNotes } from './workoutNotes';

const strengthGoal = { kind: 'build_strength', title: 'Get stronger', status: 'active' };

describe('clearanceLine', () => {
    it('names a condition that deserves a clinician’s word', () => {
        const line = clearanceLine(['heart_disease']);
        expect(line).toContain('Heart disease');
        expect(line).toContain('clinician');
    });

    it('says nothing for a condition that needs no such note', () => {
        expect(clearanceLine(['high_cholesterol'])).toBeNull();
        expect(clearanceLine([])).toBeNull();
    });

    it('names at most two conditions', () => {
        const line = clearanceLine(['heart_disease', 'pregnancy', 'osteoporosis']);
        expect(line).toContain('Heart disease and Pregnancy');
        expect(line).not.toContain('Osteoporosis');
    });
});

describe('proteinLine', () => {
    it('reads the person’s own target and their own week', () => {
        const line = proteinLine({ goals: [strengthGoal], proteinPerDay: 62, proteinTargetG: 120 });
        expect(line).toContain('62 g');
    });

    it('stays quiet when there is no protein target to read against', () => {
        expect(proteinLine({ goals: [strengthGoal], proteinPerDay: 40, proteinTargetG: null })).toBeNull();
    });

    it('stays quiet when the week is already near the target', () => {
        expect(proteinLine({ goals: [strengthGoal], proteinPerDay: 110, proteinTargetG: 120 })).toBeNull();
    });

    it('stays quiet without a strength goal', () => {
        const lose = { kind: 'lose_weight', status: 'active' };
        expect(proteinLine({ goals: [lose], proteinPerDay: 40, proteinTargetG: 120 })).toBeNull();
    });
});

describe('workoutNotes', () => {
    it('puts the clinician note first and keeps three lines at most', () => {
        const notes = workoutNotes({
            conditions: ['heart_disease'],
            diets: ['vegetarian'],
            goals: [strengthGoal],
            sessionsThisWeek: 3,
            proteinPerDay: 50,
            proteinTargetG: 120,
        });
        expect(notes).toHaveLength(3);
        expect(notes[0]).toContain('Heart disease');
        expect(notes[1]).toContain('protein');
        expect(notes[2]).toContain('vegetarian');
    });

    it('counts the sessions towards the goal by its own name', () => {
        const notes = workoutNotes({ conditions: [], diets: [], goals: [strengthGoal], sessionsThisWeek: 1 });
        expect(notes).toContain('1 session this week towards “Get stronger”.');
    });

    it('says nothing at all for an untouched account', () => {
        expect(workoutNotes({ conditions: [], diets: [], goals: [], sessionsThisWeek: 0 })).toEqual([]);
    });
});
