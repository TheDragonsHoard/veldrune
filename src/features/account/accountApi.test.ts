import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    invoke: vi.fn(),
    signOut: vi.fn(),
    clear: vi.fn(),
    forget: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({
    supabase: {
        functions: { invoke: mocks.invoke },
        auth: { signOut: mocks.signOut },
    },
}));

vi.mock('../../lib/queryClient', () => ({ queryClient: { clear: mocks.clear } }));

vi.mock('../../lib/offlineCache', () => ({ forgetCache: mocks.forget }));

import { deleteMyAccount } from './accountApi';

describe('deleteMyAccount', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.signOut.mockResolvedValue({ error: null });
    });

    it('sends the typed confirmation, then clears this device', async () => {
        mocks.invoke.mockResolvedValue({ data: { deleted: true }, error: null });

        await deleteMyAccount();

        expect(mocks.invoke).toHaveBeenCalledWith('delete-account', {
            body: { confirm: 'delete my account' },
        });
        expect(mocks.forget).toHaveBeenCalledOnce();
        expect(mocks.clear).toHaveBeenCalledOnce();
        expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    it("shows the function's reason when it refuses", async () => {
        mocks.invoke.mockResolvedValue({
            data: null,
            error: {
                message: 'Request failed',
                context: new Response(
                    JSON.stringify({
                        error: "You're the only Host of a household where others have logins. Make someone else Host first.",
                    }),
                    { status: 400 },
                ),
            },
        });

        await expect(deleteMyAccount()).rejects.toThrow(
            "You're the only Host of a household where others have logins. Make someone else Host first.",
        );
        expect(mocks.forget).not.toHaveBeenCalled();
        expect(mocks.signOut).not.toHaveBeenCalled();
    });

    it('does not sign out on this device when the account was kept', async () => {
        mocks.invoke.mockResolvedValue({
            data: { error: 'Your account could not be deleted.' },
            error: null,
        });

        await expect(deleteMyAccount()).rejects.toThrow('Your account could not be deleted.');
        expect(mocks.clear).not.toHaveBeenCalled();
        expect(mocks.signOut).not.toHaveBeenCalled();
    });
});
