import { useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';

/** The kinds a person can keep off their phone (push_prefs_phase37.sql). The bell still shows them all. */
export const PUSH_KINDS = [
    { key: 'message_direct', label: 'Direct and group messages' },
    { key: 'message_household', label: 'Household channel messages' },
    { key: 'recipe_comment', label: 'Recipe comments' },
    { key: 'chores', label: 'Chores given to you, rewards and home jobs due' },
    { key: 'budget_due', label: 'Bill reminders' },
    { key: 'chores_done', label: 'Chores done (Hosts who asked for these)' },
    { key: 'deals', label: 'Daily deals on what you buy' },
    { key: 'garden', label: 'Garden: frost warnings, jobs due and houseplant care' },
    { key: 'meds', label: 'Medicines: due, not marked, refills' },
    { key: 'appointments', label: 'Health appointments, the day before' },
    { key: 'digest', label: 'Sunday summary of the week ahead' },
] as const;

export type PushKind = (typeof PUSH_KINDS)[number]['key'];

export async function fetchPushMuted(): Promise<string[]> {
    // Row-level security returns only the signed-in person's row
    const { data, error } = await supabase.from('push_preferences').select('muted').maybeSingle();
    if (error) throw error;
    return data?.muted ?? [];
}

export async function savePushMuted(muted: string[]): Promise<void> {
    const { error } = await supabase.rpc('set_push_muted', { muted_input: muted });
    if (error) throw error;
}

const NONE: string[] = [];

/** One choice per person, for all their devices; cached for the sign-in. */
export function usePushMuted() {
    const load = useCallback(() => fetchPushMuted(), []);
    const query = useAsyncData(['push-muted'], load, undefined, { staleTime: 5 * 60_000 });
    return { muted: query.data ?? NONE, loading: query.loading, setData: query.setData, refresh: query.refresh };
}
