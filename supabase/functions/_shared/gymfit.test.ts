import { describe, expect, it } from 'vitest';
import {
    GymfitError,
    muscleNames,
    readGymfitFailure,
    toCandidate,
    toRef,
} from './gymfit.ts';

const headers = (values: Record<string, string> = {}) => new Headers(values);

describe('what a GymFit refusal means', () => {
    it('reads a per-minute limit as busy, and keeps the wait it asked for', () => {
        const error = readGymfitFailure(429, headers({ 'retry-after': '12', 'x-quota-remaining': '40' }), null);
        expect(error.kind).toBe('busy');
        expect(error.retryAfter).toBe(12);
        expect(error.message).toMatch(/Try again in a moment/);
    });

    it('tells an empty monthly quota apart from a busy minute', () => {
        const error = readGymfitFailure(429, headers({ 'x-quota-remaining': '0' }), null);
        expect(error.kind).toBe('quota');
        expect(error.message).toMatch(/used up for this month/);
        expect(error.message).toMatch(/saved routines still work/);
    });

    it('never puts a key in the message, whatever the body says', () => {
        const error = readGymfitFailure(401, headers(), { detail: 'bad key abc123' });
        expect(error.kind).toBe('denied');
        expect(error.message).not.toMatch(/abc123/);
    });

    it('says an exercise has gone rather than blaming the person', () => {
        expect(readGymfitFailure(404, headers(), null).kind).toBe('missing');
    });

    it('treats a server error as the service being down', () => {
        const error = readGymfitFailure(503, headers(), null);
        expect(error.kind).toBe('down');
        expect(error.message).toMatch(/isn't answering/);
    });

    it('keeps a short detail, drops a long one', () => {
        expect(readGymfitFailure(400, headers(), { detail: 'limit must be 1-50' }).message).toMatch(/limit must be 1-50/);
        expect(readGymfitFailure(400, headers(), { detail: 'x'.repeat(400) }).message).not.toMatch(/xxxx/);
    });

    it('is a real Error, so the function wrapper can report it', () => {
        expect(readGymfitFailure(500, headers(), null)).toBeInstanceOf(GymfitError);
    });
});

describe('turning their answers into ours', () => {
    it('keeps only the id, slug and name for a saved routine', () => {
        const ref = toRef({ id: 'ex-1', slug: 'squat-barbell', name: 'Squat (Barbell)' });
        expect(ref).toEqual({ exerciseId: 'ex-1', slug: 'squat-barbell', name: 'Squat (Barbell)' });
        // No instructions, muscles or tips travel with it
        expect(Object.keys(ref)).toHaveLength(3);
    });

    it('reads a search result as a candidate, and skips a broken one', () => {
        const candidate = toCandidate({
            id: 'ex-2',
            slug: null,
            name: 'Push-up',
            equipment: 'Bodyweight',
            difficulty: 'Beginner',
            primaryGroups: ['Chest'],
        });
        expect(candidate).toEqual({
            id: 'ex-2',
            slug: null,
            name: 'Push-up',
            equipment: 'Bodyweight',
            difficulty: 'Beginner',
            primaryGroups: ['Chest'],
        });
        expect(toCandidate({ id: '', slug: null, name: 'Nothing' })).toBeNull();
    });

    it('names muscles by their common name, without duplicates', () => {
        const names = muscleNames([
            { name: 'Pectoralis major', commonName: 'Pecs' },
            { name: 'Pectoralis major', commonName: 'Pecs' },
            { name: 'Triceps brachii', commonName: null },
            { name: null, commonName: null },
        ]);
        expect(names).toEqual(['Pecs', 'Triceps brachii']);
    });
});
