// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
    households: [] as { id: string; name: string }[],
}));

const mocks = vi.hoisted(() => ({
    reportIssue: vi.fn(),
    refresh: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({ supabase: {} }));

vi.mock('../../lib/auth', () => ({
    getErrorMessage: (err: unknown) => (err instanceof Error ? err.message : String(err)),
}));

vi.mock('../../lib/useAsyncData', () => ({
    useAsyncData: () => ({
        data: [],
        loading: false,
        error: null,
        refresh: mocks.refresh,
    }),
}));

vi.mock('../households', () => ({
    useHouseholds: () => ({ households: state.households, loading: false }),
}));

vi.mock('../admin/adminApi', () => ({
    fetchMyIssues: vi.fn(),
    fetchMyIssueReplies: vi.fn(),
    notifyAdminsOfReporterReply: vi.fn(),
    replyToMyIssue: vi.fn(),
    reportIssue: (...args: unknown[]) => mocks.reportIssue(...args),
}));

import { ReportProblemPage } from './ReportProblemPage';

function fillReport() {
    fireEvent.change(screen.getByLabelText('What went wrong?'), {
        target: { value: 'Invitation is broken' },
    });
    fireEvent.change(screen.getByLabelText('What happened?'), {
        target: { value: 'The link says the household is gone.' },
    });
}

describe('ReportProblemPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        state.households = [];
        mocks.reportIssue.mockResolvedValue(undefined);
        mocks.refresh.mockResolvedValue(undefined);
    });

    afterEach(cleanup);

    it('lets a signed-in person with no household send a report', async () => {
        render(<ReportProblemPage />);

        expect(screen.queryByLabelText(/Household/)).toBeNull();
        expect(screen.getByText(/You are not in a household/)).toBeTruthy();

        fillReport();
        const button = screen.getByRole('button', { name: 'Send the report' }) as HTMLButtonElement;
        expect(button.disabled).toBe(false);
        fireEvent.click(button);

        await waitFor(() =>
            expect(mocks.reportIssue).toHaveBeenCalledWith(
                null,
                'Invitation is broken',
                'The link says the household is gone.',
                'bug',
            ),
        );
        expect(await screen.findByText('Thank you. Your report is in the queue.')).toBeTruthy();
    });

    it('defaults to the first household when the person has one', async () => {
        state.households = [{ id: 'h1', name: 'Home' }];
        render(<ReportProblemPage />);

        const select = screen.getByLabelText('Household (optional)') as HTMLSelectElement;
        expect(select.value).toBe('h1');

        fillReport();
        fireEvent.click(screen.getByRole('button', { name: 'Send the report' }));

        await waitFor(() =>
            expect(mocks.reportIssue).toHaveBeenCalledWith(
                'h1',
                'Invitation is broken',
                'The link says the household is gone.',
                'bug',
            ),
        );
    });

    it('sends an account-only report when No household is chosen', async () => {
        state.households = [{ id: 'h1', name: 'Home' }];
        render(<ReportProblemPage />);

        fireEvent.change(screen.getByLabelText('Household (optional)'), { target: { value: '' } });
        fillReport();
        fireEvent.click(screen.getByRole('button', { name: 'Send the report' }));

        await waitFor(() =>
            expect(mocks.reportIssue).toHaveBeenCalledWith(
                null,
                'Invitation is broken',
                'The link says the household is gone.',
                'bug',
            ),
        );
    });
});
