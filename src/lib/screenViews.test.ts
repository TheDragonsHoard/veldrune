import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: { rpc: vi.fn() } }));
import { screenName, shouldCount } from './screenViews';

const hid = '3f2c1a9e-0b7d-4c55-9a11-2e8f6d4b7c01';
const rid = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

describe('the screen counter', () => {
    it('sends the route pattern, never an id', () => {
        expect(screenName(`/h/${hid}/kitchen`)).toBe('/h/:id/kitchen');
        expect(screenName(`/h/${hid}/kitchen/${rid}`)).toBe('/h/:id/kitchen/:item');
        expect(screenName(`/messages/${rid}`)).toBe('/messages/:item');
    });

    it('keeps named screens apart from items', () => {
        expect(screenName(`/h/${hid}/kitchen/find`)).toBe('/h/:id/kitchen/find');
        expect(screenName(`/h/${hid}/garden/species/monstera-deliciosa`)).toBe('/h/:id/garden/species/:item');
    });

    it('never counts the admin pages or an unknown path', () => {
        expect(screenName('/admin')).toBeNull();
        expect(screenName('/admin/users')).toBeNull();
        expect(screenName('/sign-in')).toBeNull();
        expect(screenName('/something/else')).toBeNull();
    });

    it('fits the database rule for a screen name', () => {
        const rule = /^\/[a-z0-9/:_-]{0,79}$/;
        for (const path of [`/h/${hid}/plants/library/Ficus%20lyrata`, '/account/reports', `/h/${hid}`]) {
            const name = screenName(path);
            expect(name).not.toBeNull();
            expect(rule.test(name!.toLowerCase())).toBe(true);
        }
    });

    it('does not count the same screen twice in a row, and stops at 200 a load', () => {
        expect(shouldCount('/h/:id/kitchen', null, 0)).toBe(true);
        expect(shouldCount('/h/:id/kitchen', '/h/:id/kitchen', 1)).toBe(false);
        expect(shouldCount('/h/:id/shopping', '/h/:id/kitchen', 1)).toBe(true);
        expect(shouldCount('/h/:id/shopping', '/h/:id/kitchen', 200)).toBe(false);
        expect(shouldCount(null, null, 0)).toBe(false);
    });
});
