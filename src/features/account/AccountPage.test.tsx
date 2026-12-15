// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const deleteMyAccount = vi.fn();
const downloadMyData = vi.fn();

vi.mock('../../lib/supabase', () => ({ supabase: {} }));

vi.mock('../auth', () => ({
    useAuth: () => ({ user: { email: 'ana@example.com' } }),
}));

vi.mock('./accountApi', () => ({
    deleteMyAccount: (...args: unknown[]) => deleteMyAccount(...args),
    downloadMyData: (...args: unknown[]) => downloadMyData(...args),
}));

import { AccountPage } from './AccountPage';

function renderPage() {
    return render(
        <MemoryRouter initialEntries={['/account?tab=account']}>
            <Routes>
                <Route path="/account" element={<AccountPage />} />
                <Route path="/sign-in" element={<p>Sign in</p>} />
            </Routes>
        </MemoryRouter>,
    );
}

describe('AccountPage links', () => {
    afterEach(cleanup);

    it('links to Report a problem at every width (not only from the phone menu)', async () => {
        renderPage();
        const link = await screen.findByRole('link', { name: 'Report a problem' });
        expect(link.getAttribute('href')).toBe('/account/reports');
    });
});

describe('AccountPage deleting an account', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        deleteMyAccount.mockResolvedValue(undefined);
    });

    afterEach(cleanup);

    it('keeps Delete disabled until DELETE is typed', async () => {
        renderPage();

        const button = (await screen.findByRole('button', { name: 'Delete my account' })) as HTMLButtonElement;
        expect(button.disabled).toBe(true);

        fireEvent.change(screen.getByLabelText(/Type DELETE to confirm/), { target: { value: 'delete' } });
        expect(button.disabled).toBe(false);

        fireEvent.change(screen.getByLabelText(/Type DELETE to confirm/), { target: { value: 'nothing' } });
        expect(button.disabled).toBe(true);
        expect(deleteMyAccount).not.toHaveBeenCalled();
    });

    it('deletes only after DELETE, then leaves for Sign in', async () => {
        renderPage();

        fireEvent.change(await screen.findByLabelText(/Type DELETE to confirm/), { target: { value: 'DELETE' } });
        fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));

        await waitFor(() => expect(deleteMyAccount).toHaveBeenCalledOnce());
        expect(await screen.findByText('Sign in')).toBeTruthy();
    });

    it('downloads your data and keeps the button busy until it is done', async () => {
        let finish!: () => void;
        downloadMyData.mockImplementation(
            () => new Promise<void>((resolve) => {
                finish = resolve;
            }),
        );

        renderPage();

        const button = (await screen.findByRole('button', { name: 'Download my data' })) as HTMLButtonElement;
        fireEvent.click(button);
        expect(downloadMyData).toHaveBeenCalledOnce();
        expect(button.disabled).toBe(true);

        finish();
        await waitFor(() => expect(button.disabled).toBe(false));
    });

    it('shows why the download failed', async () => {
        downloadMyData.mockRejectedValue(new Error('No export available.'));

        renderPage();

        fireEvent.click(await screen.findByRole('button', { name: 'Download my data' }));

        expect(await screen.findByText('No export available.')).toBeTruthy();
    });

    it('keeps the danger Delete button busy while the account is removed', async () => {
        let finish!: () => void;
        deleteMyAccount.mockImplementation(
            () =>
                new Promise<void>((resolve) => {
                    finish = resolve;
                }),
        );

        renderPage();

        fireEvent.change(await screen.findByLabelText(/Type DELETE to confirm/), { target: { value: 'DELETE' } });
        const button = (await screen.findByRole('button', { name: 'Delete my account' })) as HTMLButtonElement;
        expect(button.className).toContain('btn--danger');

        fireEvent.click(button);
        expect(deleteMyAccount).toHaveBeenCalledOnce();
        expect(button.disabled).toBe(true);

        finish();
        expect(await screen.findByText('Sign in')).toBeTruthy();
    });

    it('shows why the deletion failed and keeps the page', async () => {
        deleteMyAccount.mockRejectedValue(
            new Error("You're the only Host of a household where others have logins. Make someone else Host first."),
        );

        renderPage();

        fireEvent.change(await screen.findByLabelText(/Type DELETE to confirm/), { target: { value: 'DELETE' } });
        fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));

        expect(
            await screen.findByText("You're the only Host of a household where others have logins. Make someone else Host first."),
        ).toBeTruthy();
        expect(screen.queryByText('Sign in')).toBeNull();
        await waitFor(() =>
            expect((screen.getByRole('button', { name: 'Delete my account' }) as HTMLButtonElement).disabled).toBe(false),
        );
    });
});
