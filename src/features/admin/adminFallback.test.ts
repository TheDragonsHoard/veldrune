import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }));

import { fetchAdminAnalytics, fetchAdminUsers } from './adminApi';
import { NEEDS_MIGRATION, adminRpc, isMissingFunction } from './adminRpc';

const missing = {
    code: 'PGRST202',
    message: 'Could not find the function public.admin_table_sizes without parameters in the schema cache',
};

describe('before the stage 3 migration is applied', () => {
    beforeEach(() => rpc.mockReset());

    it('recognises a function the database does not have yet', () => {
        expect(isMissingFunction(missing)).toBe(true);
        expect(isMissingFunction({ code: '42501', message: 'permission denied' })).toBe(false);
        expect(isMissingFunction(null)).toBe(false);
    });

    it('says so in plain words instead of the schema-cache text', async () => {
        rpc.mockResolvedValue({ data: null, error: missing });
        await expect(adminRpc('admin_errors')).rejects.toThrow(NEEDS_MIGRATION);
    });

    it('opens the overview with the older row counts', async () => {
        rpc.mockImplementation(async (fn: string) => {
            if (fn === 'admin_table_sizes') return { data: null, error: missing };
            if (fn === 'admin_data_used') return { data: [{ table_name: 'people', row_count: 5 }], error: null };
            if (fn === 'admin_database_size') return { data: 1024, error: null };
            return { data: [], error: null };
        });
        const analytics = await fetchAdminAnalytics(30);
        expect(analytics.tables).toEqual([{ table_name: 'people', estimated_rows: 5, total_bytes: 0 }]);
    });

    it('lists users with the older function', async () => {
        rpc.mockImplementation(async (fn: string) => {
            if (fn === 'admin_users_page') return { data: null, error: missing };
            if (fn === 'admin_users')
                return {
                    data: [{ user_id: 'u1', email: 'a@example.com', confirmed: true, households: [{ id: 'h1' }] }],
                    error: null,
                };
            return { data: [], error: null };
        });
        const users = await fetchAdminUsers('', '');
        expect(users[0]).toMatchObject({ user_id: 'u1', household_count: 1, last_active: null });
    });

    it('passes any other error through', async () => {
        rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'permission denied' } });
        await expect(adminRpc('admin_errors')).rejects.toMatchObject({ code: '42501' });
    });
});
