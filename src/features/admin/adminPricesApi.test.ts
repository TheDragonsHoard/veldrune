import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    rpc: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({ supabase: { rpc: mocks.rpc } }));

import { fetchAnalystExport } from './adminPricesApi';

describe('fetchAnalystExport', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('sends the written reason with the download request', async () => {
        mocks.rpc.mockResolvedValue({
            data: { rows: [{ product_name: 'Large eggs' }], capped: false },
            error: null,
        });

        const result = await fetchAnalystExport('offer_facts', 30, '  Checking the offer download  ');

        expect(mocks.rpc).toHaveBeenCalledWith('admin_analyst_export', {
            dataset_input: 'offer_facts',
            days_input: 30,
            reason_input: 'Checking the offer download',
        });
        expect(result).toEqual({ rows: [{ product_name: 'Large eggs' }], capped: false });
    });
});
