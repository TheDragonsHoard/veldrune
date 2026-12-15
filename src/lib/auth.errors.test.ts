// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: {} }));

import { getErrorMessage } from './auth';

/** A PostgREST error as supabase-js returns it: a plain object, not an Error. */
const pg = (code: string, message: string) => ({ code, message, details: null, hint: null });

describe('getErrorMessage', () => {
    it('turns a policy refusal into plain words, without the table name', () => {
        const text = getErrorMessage(pg('42501', 'new row violates row-level security policy for table "recipes"'));
        expect(text).toBe("You don't have permission to do that. Ask your household's Host if you think you should.");
        expect(text).not.toContain('recipes');
    });

    it("keeps Veldrune's own message even when it uses the same code", () => {
        expect(getErrorMessage(pg('42501', 'Only a platform admin can do that.'))).toBe('Only a platform admin can do that.');
        expect(getErrorMessage(pg('22023', 'Give the report a short title and a few words about it.'))).toBe(
            'Give the report a short title and a few words about it.',
        );
    });

    it('hides constraint names', () => {
        const text = getErrorMessage(pg('23505', 'duplicate key value violates unique constraint "lists_household_name_key"'));
        expect(text).toBe('That already exists. Refresh to see it.');
        expect(getErrorMessage(pg('23503', 'insert or update on table "x" violates foreign key constraint "y"'))).toBe(
            'Something this needs was removed. Refresh and try again.',
        );
        expect(getErrorMessage(pg('23514', 'new row for relation "x" violates check constraint "y"'))).toBe(
            "Something you entered isn't allowed. Check the details and try again.",
        );
    });

    it('says the sign-in expired rather than "JWT expired"', () => {
        expect(getErrorMessage(pg('PGRST301', 'JWT expired'))).toBe('Your sign-in has expired. Sign in again to carry on.');
    });

    it('still reads ordinary Error objects', () => {
        expect(getErrorMessage(new Error('No export available.'))).toBe('No export available.');
        expect(getErrorMessage(null)).toBe('Something went wrong. Please try again.');
    });
});
