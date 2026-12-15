import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    rpc: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({ supabase: { rpc: mocks.rpc } }));

import { adminDisconnectCalendar, reportIssue } from './adminApi';

describe('adminApi stage 2 fixes', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.rpc.mockResolvedValue({ error: null });
    });

    it('sends a household-less report with a null household', async () => {
        await reportIssue(null, '  Invitation is broken  ', '  The link is gone.  ');

        expect(mocks.rpc).toHaveBeenCalledWith('report_issue', {
            p_household: null,
            p_title: 'Invitation is broken',
            p_description: 'The link is gone.',
            p_category: 'other',
        });
    });

    it('uses the complete admin Google disconnect path', async () => {
        await adminDisconnectCalendar('h1', '  Clearing the connection  ');

        expect(mocks.rpc).toHaveBeenCalledWith('admin_google_disconnect', {
            p_household: 'h1',
            p_reason: 'Clearing the connection',
        });
    });
});
