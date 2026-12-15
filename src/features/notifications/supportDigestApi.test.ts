import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    invoke: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({
    supabase: { functions: { invoke: mocks.invoke }, rpc: vi.fn() },
}));

import { sendTestSupportEmail } from './supportDigestApi';

describe('sendTestSupportEmail', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('sends the reason the admin typed to admin-actions', async () => {
        mocks.invoke.mockResolvedValue({ data: { to: 'admin@example.com' }, error: null });

        expect(await sendTestSupportEmail('  Checking mail setup  ')).toBe('admin@example.com');
        expect(mocks.invoke).toHaveBeenCalledWith('admin-actions', {
            body: { action: 'test_support_email', reason: 'Checking mail setup' },
        });
    });
});
