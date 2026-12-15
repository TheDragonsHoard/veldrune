// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ adminRpc: vi.fn() }));

vi.mock('../../lib/supabase', () => ({ supabase: { rpc: vi.fn(), storage: { from: vi.fn() } } }));
vi.mock('./adminRpc', () => ({ adminRpc: (...args: unknown[]) => mocks.adminRpc(...args) }));

import { AdminRequestsInbox } from './AdminRequestsInbox';

const request = (id: string, title: string) => ({
    id,
    title,
    description: 'Printing in dark mode wastes ink.',
    category: 'other',
    status: 'new',
    is_public: true,
    hidden: false,
    votes: 3,
    author_email: 'ana@example.com',
    household_name: null,
    merged_into: null,
    merged_into_title: null,
    screenshot_path: null,
    created_at: '2026-12-01T12:00:00Z',
    updated_at: '2026-12-01T12:00:00Z',
});

function renderInbox() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={client}>
            <MemoryRouter initialEntries={['/admin/issues?inbox=requests']}>
                <AdminRequestsInbox />
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

describe('the feature request inbox', () => {
    beforeEach(() => {
        mocks.adminRpc.mockReset();
        mocks.adminRpc.mockImplementation(async (fn: string) => {
            if (fn === 'admin_feature_requests') return [request('r1', 'Dark mode for print'), request('r2', 'Print without colour')];
            if (fn === 'admin_feature_request_status') return 3;
            if (fn === 'admin_feature_request_merge') return 3;
            if (fn === 'admin_expired_request_screenshots') return [];
            return null;
        });
    });
    afterEach(cleanup);

    it('changes a status with a reason and says how many voters were told', async () => {
        renderInbox();

        expect(await screen.findByText('Dark mode for print')).toBeTruthy();
        fireEvent.click(screen.getAllByRole('button', { name: 'Change status' })[0]);
        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'planned' } });
        fireEvent.change(screen.getByPlaceholderText('At least 10 characters'), { target: { value: 'Planned for January' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save status' }));

        await waitFor(() =>
            expect(mocks.adminRpc).toHaveBeenCalledWith('admin_feature_request_status', {
                p_request: 'r1',
                p_status: 'planned',
                p_reply: null,
                p_reason: 'Planned for January',
            }),
        );
        expect(await screen.findByText(/3 voters were told/)).toBeTruthy();
    });

    it('merges into another request, never into itself', async () => {
        renderInbox();

        await screen.findByText('Dark mode for print');
        fireEvent.click(screen.getAllByRole('button', { name: 'Merge into…' })[0]);
        const options = Array.from((screen.getByRole('combobox') as HTMLSelectElement).options).map((o) => o.value);
        expect(options).toEqual(['r2']);
        fireEvent.change(screen.getByPlaceholderText('At least 10 characters'), { target: { value: 'Same idea, merging' } });
        fireEvent.click(screen.getByRole('button', { name: 'Merge' }));
        await waitFor(() =>
            expect(mocks.adminRpc).toHaveBeenCalledWith('admin_feature_request_merge', {
                p_from: 'r1',
                p_into: 'r2',
                p_reason: 'Same idea, merging',
            }),
        );
    });
});
