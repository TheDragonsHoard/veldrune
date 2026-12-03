import { useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';

/** The Host's own choices for the overview's chores card (chore_overview_phase35.sql). */
export interface ChoreViewSettings {
    /** Show everyone's chores, not just their own and unclaimed pet tasks. */
    showAll: boolean;
    /** A notification when chores and pet tasks are done. */
    notifyDone: boolean;
}

const DEFAULTS: ChoreViewSettings = { showAll: false, notifyDone: false };

export async function fetchChoreViewSettings(householdId: string): Promise<ChoreViewSettings> {
    // Row-level security returns only the signed-in person's row
    const { data, error } = await supabase
        .from('chore_view_settings')
        .select('show_all, notify_done')
        .eq('household_id', householdId)
        .maybeSingle();
    if (error) throw error;
    return data ? { showAll: data.show_all, notifyDone: data.notify_done } : DEFAULTS;
}

export async function saveChoreViewSettings(householdId: string, settings: ChoreViewSettings): Promise<void> {
    const { error } = await supabase.rpc('set_chore_view_settings', {
        household_id_input: householdId,
        show_all_input: settings.showAll,
        notify_done_input: settings.notifyDone,
    });
    if (error) throw error;
}

export function useChoreViewSettings(householdId: string) {
    const load = useCallback(() => fetchChoreViewSettings(householdId), [householdId]);
    const query = useAsyncData(['chore-view', householdId], load, undefined, { staleTime: 5 * 60_000 });
    return { settings: query.data ?? DEFAULTS, setData: query.setData, refresh: query.refresh };
}
