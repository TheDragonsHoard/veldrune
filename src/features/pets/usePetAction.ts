import { useState } from 'react';
import { messageOf } from './petsApi';

export interface PetNotice {
    tone: 'success' | 'error';
    text: string;
}

/**
 * One change on the Pets tab: while it runs its button shows a spinner, then
 * the board reloads and a notice says what happened (or why it didn't).
 * Shared by the Pets and Routines managers so both behave the same.
 */
export function usePetAction(refresh: () => Promise<unknown>) {
    const [busy, setBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState<PetNotice | null>(null);

    async function run(key: string, action: () => Promise<unknown>, success: string) {
        setBusy(key);
        setNotice(null);
        try {
            await action();
            setNotice({ tone: 'success', text: success });
            await refresh();
        } catch (err) {
            setNotice({ tone: 'error', text: messageOf(err) });
        } finally {
            setBusy(null);
        }
    }

    return { busy, notice, setNotice, run };
}
