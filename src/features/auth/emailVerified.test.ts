import { describe, expect, it } from 'vitest';
import { isEmailVerified } from './emailVerified';

describe('isEmailVerified', () => {
    it('says no when nobody is signed in', () => {
        expect(isEmailVerified(null)).toBe(false);
        expect(isEmailVerified(undefined)).toBe(false);
    });

    it('says no for an account that has not opened its link', () => {
        expect(isEmailVerified({ email_confirmed_at: null, confirmed_at: null })).toBe(false);
        expect(isEmailVerified({})).toBe(false);
        expect(isEmailVerified({ email_confirmed_at: '' })).toBe(false);
    });

    it('says yes once the link has been opened', () => {
        expect(isEmailVerified({ email_confirmed_at: '2026-12-07T10:00:00Z' })).toBe(true);
    });

    it('reads the older confirmed_at column too', () => {
        expect(isEmailVerified({ confirmed_at: '2026-12-07T10:00:00Z' })).toBe(true);
    });
});
