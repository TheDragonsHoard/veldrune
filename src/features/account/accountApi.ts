import { supabase } from '../../lib/supabase';
import { queryClient } from '../../lib/queryClient';
import { forgetCache } from '../../lib/offlineCache';

/** Everything Veldrune holds about the signed-in person (export_my_data), saved as a file. */
export async function downloadMyData(): Promise<void> {
    const { data, error } = await supabase.rpc('export_my_data');
    if (error) throw error;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `veldrune-my-data-${day}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/** Deletes the account through the delete-account Edge Function, then signs out on this device. */
export async function deleteMyAccount(): Promise<void> {
    const { data, error } = await supabase.functions.invoke<{ deleted?: boolean; error?: string }>('delete-account', {
        body: { confirm: 'delete my account' },
    });
    if (error) {
        // The function's own message (for example "You're the only Host of ...") is in the response body
        const context = (error as { context?: Response }).context;
        const body = context ? await context.json().catch(() => null) : null;
        throw new Error(body?.error ?? error.message);
    }
    if (!data?.deleted) throw new Error(data?.error ?? 'Your account could not be deleted.');
    forgetCache();
    queryClient.clear();
    // The sign-in is already gone on the server, so only this device's session is cleared
    await supabase.auth.signOut({ scope: 'local' });
}
