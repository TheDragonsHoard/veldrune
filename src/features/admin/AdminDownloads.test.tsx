// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    fetchAnalystExport: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({ supabase: {} }));

vi.mock('./adminPricesApi', () => ({
    fetchAnalystExport: (...args: unknown[]) => mocks.fetchAnalystExport(...args),
}));

import { AdminDownloads } from './AdminDownloads';

describe('AdminDownloads', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.fetchAnalystExport.mockResolvedValue({ rows: [{ product_name: 'Large eggs' }], capped: false });
        vi.stubGlobal('URL', {
            ...URL,
            createObjectURL: vi.fn(() => 'blob:test'),
            revokeObjectURL: vi.fn(),
        });
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    });

    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('requires a written reason before downloading a CSV', async () => {
        render(<AdminDownloads />);

        fireEvent.click(screen.getByRole('button', { name: 'Download store and flyer offers' }));
        const confirm = screen.getByRole('button', { name: 'Download CSV' }) as HTMLButtonElement;
        expect(confirm.disabled).toBe(true);

        fireEvent.change(screen.getByLabelText('Reason (kept in the audit log)'), {
            target: { value: 'Checking the offer facts export' },
        });
        expect(confirm.disabled).toBe(false);
        fireEvent.click(confirm);

        await waitFor(() =>
            expect(mocks.fetchAnalystExport).toHaveBeenCalledWith(
                'offer_facts',
                90,
                'Checking the offer facts export',
            ),
        );
        expect(await screen.findByText('Saved 1 row.')).toBeTruthy();
    });
});
