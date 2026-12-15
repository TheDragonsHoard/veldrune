import { describe, expect, it, vi } from 'vitest';

vi.mock('./errorReport', () => ({ reportError: vi.fn() }));

import { fetchAllRows } from './fetchAllRows';

/** A stand-in table that, like PostgREST, answers at most `cap` rows per request. */
function table(total: number, cap = 1000) {
    const rows = Array.from({ length: total }, (_, i) => ({ id: i }));
    const calls: [number, number][] = [];
    const page = (from: number, to: number) => {
        calls.push([from, to]);
        const end = Math.min(to + 1, from + cap);
        return Promise.resolve({ data: rows.slice(from, end), error: null });
    };
    return { page, calls };
}

describe('fetchAllRows', () => {
    it('returns every row past the 1,000-row cap, in order', async () => {
        const { page, calls } = table(2350);
        const rows = await fetchAllRows(page);
        expect(rows).toHaveLength(2350);
        expect(rows[0]).toEqual({ id: 0 });
        expect(rows[2349]).toEqual({ id: 2349 });
        expect(calls).toEqual([
            [0, 999],
            [1000, 1999],
            [2000, 2999],
        ]);
    });

    it('asks again after an exactly full page, and stops on the empty one', async () => {
        const { page, calls } = table(1000);
        expect(await fetchAllRows(page)).toHaveLength(1000);
        expect(calls).toHaveLength(2);
    });

    it('makes one request for a short list', async () => {
        const { page, calls } = table(12);
        expect(await fetchAllRows(page)).toHaveLength(12);
        expect(calls).toHaveLength(1);
    });

    it('throws the error rather than returning part of the list', async () => {
        const failure = new Error('boom');
        const page = () => Promise.resolve({ data: null, error: failure });
        await expect(fetchAllRows(page)).rejects.toBe(failure);
    });
});
