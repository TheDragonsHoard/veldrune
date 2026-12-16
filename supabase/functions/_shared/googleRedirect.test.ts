import { describe, expect, it } from 'vitest';
import { googleRedirectUri } from './googleRedirect';

describe('googleRedirectUri', () => {
    it('uses the Supabase callback when no override is set', () => {
        expect(googleRedirectUri('https://proj.supabase.co')).toBe(
            'https://proj.supabase.co/functions/v1/google-calendar-callback',
        );
    });

    it('uses the override, trimmed of spaces and trailing slashes', () => {
        expect(googleRedirectUri('https://proj.supabase.co', ' https://www.veldruneapp.com/api/google-calendar-callback/ ')).toBe(
            'https://www.veldruneapp.com/api/google-calendar-callback',
        );
    });

    it('falls back when the override is empty', () => {
        expect(googleRedirectUri('https://proj.supabase.co/', '')).toBe(
            'https://proj.supabase.co/functions/v1/google-calendar-callback',
        );
        expect(googleRedirectUri('https://proj.supabase.co', null)).toBe(
            'https://proj.supabase.co/functions/v1/google-calendar-callback',
        );
    });
});
