// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    getSession: vi.fn(),
    onAuthStateChange: vi.fn(),
    rpc: vi.fn(),
    restoreCache: vi.fn(),
    forgetCache: vi.fn(),
    startSavingCache: vi.fn(),
    queryClear: vi.fn(),
    forgetQueuedTicks: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({
    supabase: {
        auth: {
            getSession: mocks.getSession,
            onAuthStateChange: mocks.onAuthStateChange,
        },
        rpc: mocks.rpc,
    },
}));

vi.mock('../../lib/offlineCache', () => ({
    restoreCache: mocks.restoreCache,
    forgetCache: mocks.forgetCache,
    startSavingCache: mocks.startSavingCache,
}));

vi.mock('../../lib/queryClient', () => ({ queryClient: { clear: mocks.queryClear } }));

vi.mock('../shopping/offlineShopping', () => ({ forgetQueuedTicks: mocks.forgetQueuedTicks }));

vi.mock('../../lib/auth', () => ({ fetchSignedInUser: vi.fn() }));

import { AuthProvider } from './AuthProvider';
import { useAuth } from './useAuth';

function Probe() {
    const { loading, user } = useAuth();
    return <p>{loading ? 'Loading' : (user?.email ?? 'Signed out')}</p>;
}

describe('AuthProvider', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getSession.mockResolvedValue({ data: { session: null } });
        mocks.onAuthStateChange.mockReturnValue({
            data: { subscription: { unsubscribe: vi.fn() } },
        });
        mocks.rpc.mockResolvedValue({ data: null, error: null });
        mocks.restoreCache.mockResolvedValue(undefined);
        mocks.startSavingCache.mockReturnValue(undefined);
    });

    afterEach(cleanup);

    it('shows signed out instead of spinning when getSession fails', async () => {
        mocks.getSession.mockRejectedValue(new Error('Network is down'));

        render(
            <AuthProvider>
                <Probe />
            </AuthProvider>,
        );

        expect(await screen.findByText('Signed out')).toBeTruthy();
        expect(screen.queryByText('Loading')).toBeNull();
    });

    it('still signs the person in when the offline cache cannot be restored', async () => {
        mocks.getSession.mockResolvedValue({
            data: { session: { user: { id: 'u1', email: 'ana@example.com' } } },
        });
        mocks.restoreCache.mockRejectedValue(new Error('IndexedDB is unavailable'));

        render(
            <AuthProvider>
                <Probe />
            </AuthProvider>,
        );

        expect(await screen.findByText('ana@example.com')).toBeTruthy();
        expect(mocks.restoreCache).toHaveBeenCalledWith('u1');
        expect(screen.queryByText('Loading')).toBeNull();
    });
});
