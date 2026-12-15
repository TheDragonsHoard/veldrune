// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ adminRpc: vi.fn() }));

vi.mock('../../lib/supabase', () => ({ supabase: { rpc: vi.fn() } }));
vi.mock('./adminRpc', () => ({ adminRpc: (...args: unknown[]) => mocks.adminRpc(...args) }));

import { AdminErrorsPage } from './AdminErrorsPage';
import { AdminHouseholdsPage } from './AdminHouseholdsPage';

function renderAt(path: string, page: ReactNode) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={client}>
            <MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>
        </QueryClientProvider>,
    );
}

const summary = [
    { grp: 'size', label: '2 people', households: 31 },
    { grp: 'size', label: '5 or more people', households: null },
];

const hollis = {
    id: 'h1',
    name: 'The Hollis House',
    created_at: '2026-01-01T12:00:00Z',
    archived_at: null,
    host_name: 'Philip',
    host_email: 'philip@example.com',
    members: 3,
};

describe('the households page', () => {
    beforeEach(() => {
        mocks.adminRpc.mockReset();
        mocks.adminRpc.mockImplementation(async (fn: string) => {
            if (fn === 'admin_household_summary') return summary;
            if (fn === 'admin_household_search') return [hollis];
            return [];
        });
    });
    afterEach(cleanup);

    it('shows counts by group and never lists households before a search', async () => {
        renderAt('/admin/households', <AdminHouseholdsPage />);

        expect(await screen.findByText('31')).toBeTruthy();
        expect(screen.getByText('Fewer than 10')).toBeTruthy();
        expect(screen.getByText(/The full list is never shown/)).toBeTruthy();
        expect(screen.queryByText('The Hollis House')).toBeNull();
        expect(mocks.adminRpc.mock.calls.some(([fn]) => fn === 'admin_household_search')).toBe(false);
    });

    it('lists a household once searched for, without record counts', async () => {
        renderAt('/admin/households?q=Hollis', <AdminHouseholdsPage />);

        expect(await screen.findByText('The Hollis House')).toBeTruthy();
        expect(screen.queryByText(/shopping items/)).toBeNull();
        expect(mocks.adminRpc).toHaveBeenCalledWith('admin_household_search', expect.objectContaining({ p_search: 'Hollis' }));
    });
});

const group = {
    group_key: 'g1',
    source: 'app',
    kind: 'error',
    function_name: null,
    page: '/h/:id/kitchen',
    message: 'TypeError: Cannot read properties of undefined',
    occurrences: 4,
    variants: 2,
    first_seen: '2026-12-10T12:00:00Z',
    last_seen: '2026-12-14T12:00:00Z',
    status: 'fixed',
    priority: 'normal',
    note: null,
    triaged_at: '2026-12-12T12:00:00Z',
    seen_again: true,
};

describe('the errors page', () => {
    beforeEach(() => {
        mocks.adminRpc.mockReset();
        mocks.adminRpc.mockImplementation(async (fn: string) => (fn === 'admin_errors' ? [group] : null));
    });
    afterEach(cleanup);

    it('flags a fixed error that came back and shows its variants', async () => {
        renderAt('/admin/errors', <AdminErrorsPage />);

        expect(await screen.findByText(group.message)).toBeTruthy();
        expect(screen.getByText('Seen again')).toBeTruthy();
        expect(screen.getByText(/4 times in 2 variants/)).toBeTruthy();
    });

    it('passes the status filter from the URL', async () => {
        renderAt('/admin/errors?status=investigating', <AdminErrorsPage />);

        await waitFor(() =>
            expect(mocks.adminRpc).toHaveBeenCalledWith('admin_errors', expect.objectContaining({ p_status: 'investigating' })),
        );
    });

    it('saves triage only with a real reason', async () => {
        renderAt('/admin/errors', <AdminErrorsPage />);

        fireEvent.click(await screen.findByRole('button', { name: 'Triage' }));
        fireEvent.change(screen.getByLabelText('Status', { selector: 'select' }), { target: { value: 'investigating' } });
        fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'high' } });
        const save = screen.getByRole('button', { name: 'Save triage' }) as HTMLButtonElement;
        expect(save.disabled).toBe(true);

        fireEvent.change(screen.getByLabelText('Reason (kept in the audit log)'), {
            target: { value: 'Came back after the deploy' },
        });
        expect(save.disabled).toBe(false);
        fireEvent.click(save);

        await waitFor(() =>
            expect(mocks.adminRpc).toHaveBeenCalledWith('admin_error_triage', {
                p_group: 'g1',
                p_status: 'investigating',
                p_priority: 'high',
                p_note: null,
                p_reason: 'Came back after the deploy',
            }),
        );
    });
});
