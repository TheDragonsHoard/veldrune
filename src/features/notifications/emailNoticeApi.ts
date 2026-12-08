import { useAsyncData } from '../../lib/useAsyncData';
import { supabase } from '../../lib/supabase';

/*
  Email notices (support_inbox_phase13, Dec 8, 2026): whether support replies
  also reach a person's inbox. Off until they ask for it, one row on their own
  person, and nothing else is ever emailed. The bell always has everything.
*/

export async function fetchMyEmailNotices(): Promise<boolean> {
    const { data, error } = await supabase.rpc('my_email_notices');
    if (error) throw error;
    return Boolean(data);
}

export async function saveMyEmailNotices(on: boolean): Promise<void> {
    const { error } = await supabase.rpc('set_email_notices', { p_on: on });
    if (error) throw error;
}

/** Cached for the sign-in, like the other notification choices. */
export function useMyEmailNotices() {
    return useAsyncData(['my-email-notices'], fetchMyEmailNotices, undefined, { staleTime: 5 * 60_000 });
}
