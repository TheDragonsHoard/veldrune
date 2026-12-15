// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ adminRpc: vi.fn(), upload: vi.fn(), remove: vi.fn() }));

vi.mock('../../lib/supabase', () => ({
    supabase: {
        rpc: vi.fn(),
        storage: {
            from: () => ({
                upload: (...args: unknown[]) => mocks.upload(...args),
                remove: (...args: unknown[]) => mocks.remove(...args),
            }),
        },
    },
}));
vi.mock('../admin/adminRpc', () => ({ adminRpc: (...args: unknown[]) => mocks.adminRpc(...args) }));
vi.mock('../auth', () => ({ useAuth: () => ({ user: { id: 'user-1', email: 'ana@example.com' } }) }));
vi.mock('../households', () => ({
    useHouseholds: () => ({ households: [{ id: 'h1', name: 'The Hollis House' }], loading: false }),
}));

import { FeatureRequestsPage } from './FeatureRequestsPage';
import { screenshotProblem } from './requestsApi';

function renderAt(path: string) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={client}>
            <MemoryRouter initialEntries={[path]}>
                <FeatureRequestsPage />
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

const boardRow = {
    id: 'r1',
    title: 'Share a shopping list by text',
    status: 'planned',
    votes: 4,
    my_vote: false,
    my_notify: false,
    created_at: '2026-12-01T12:00:00Z',
};

describe('screenshot limits', () => {
    it('takes a small picture and refuses a large or odd one', () => {
        expect(screenshotProblem({ size: 500_000, type: 'image/png' })).toBeNull();
        expect(screenshotProblem({ size: 3 * 1024 * 1024, type: 'image/png' })).toMatch(/over 2 MB/);
        expect(screenshotProblem({ size: 1000, type: 'application/pdf' })).toMatch(/PNG, JPEG or WebP/);
    });
});

describe('the feature requests page', () => {
    beforeEach(() => {
        mocks.adminRpc.mockReset();
        mocks.upload.mockReset();
        mocks.remove.mockReset();
        mocks.adminRpc.mockImplementation(async (fn: string) => {
            if (fn === 'public_feature_requests') return [boardRow];
            if (fn === 'similar_feature_requests') return [boardRow];
            if (fn === 'vote_feature_request') return 5;
            if (fn === 'submit_feature_request') return 'new-id';
            if (fn === 'my_feature_requests') return [];
            return null;
        });
    });
    afterEach(cleanup);

    it('shows public titles with their status and votes, and lets people vote', async () => {
        renderAt('/account/requests');

        expect(await screen.findByText(boardRow.title)).toBeTruthy();
        expect(screen.getByText('Planned')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Vote · 4' }));
        await waitFor(() =>
            expect(mocks.adminRpc).toHaveBeenCalledWith('vote_feature_request', { p_request: 'r1', p_vote: true, p_notify: true }),
        );
    });

    it('warns against other people’s private information and shows similar requests before saving', async () => {
        renderAt('/account/requests?tab=new');

        expect(screen.getByText(/don.t include anyone else.s private information/i)).toBeTruthy();
        fireEvent.change(screen.getByLabelText('What would you like?'), { target: { value: 'Share shopping list' } });
        expect(await screen.findByText(/Already asked\? Vote for it instead/)).toBeTruthy();
        expect(screen.getByText(boardRow.title)).toBeTruthy();
    });

    it('sends a request with the chosen household and no screenshot', async () => {
        renderAt('/account/requests?tab=new');

        fireEvent.change(screen.getByLabelText('What would you like?'), { target: { value: 'Dark mode for print' } });
        fireEvent.change(screen.getByLabelText('Tell us more'), { target: { value: 'Printing in dark mode wastes ink.' } });
        fireEvent.change(screen.getByLabelText('Share with a household (optional)'), { target: { value: 'h1' } });
        fireEvent.click(screen.getByLabelText(/Show the title on the public board/));
        fireEvent.click(screen.getByRole('button', { name: 'Send the request' }));

        await waitFor(() =>
            expect(mocks.adminRpc).toHaveBeenCalledWith('submit_feature_request', {
                p_household: 'h1',
                p_title: 'Dark mode for print',
                p_description: 'Printing in dark mode wastes ink.',
                p_category: 'other',
                p_public: false,
                p_screenshot_path: null,
            }),
        );
        expect(mocks.upload).not.toHaveBeenCalled();
    });

    it('refuses a screenshot over 2 MB before anything is sent', async () => {
        renderAt('/account/requests?tab=new');

        const big = new File([new Uint8Array(3 * 1024 * 1024)], 'shot.png', { type: 'image/png' });
        fireEvent.change(screen.getByLabelText('Screenshot (optional)'), { target: { files: [big] } });
        expect(await screen.findByText(/over 2 MB/)).toBeTruthy();
        fireEvent.change(screen.getByLabelText('What would you like?'), { target: { value: 'Dark mode for print' } });
        fireEvent.change(screen.getByLabelText('Tell us more'), { target: { value: 'Printing in dark mode wastes ink.' } });
        expect((screen.getByRole('button', { name: 'Send the request' }) as HTMLButtonElement).disabled).toBe(true);
    });
});
