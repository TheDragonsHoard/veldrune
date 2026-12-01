import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';

export interface Household {
    id: string;
    name: string;
}

/** Households the signed-in user belongs to. RLS limits the results. */
export async function fetchHouseholds(): Promise<Household[]> {
    const { data, error } = await supabase
        .from('households')
        .select('id, name')
        .order('created_at');
    if (error) throw error;
    return data ?? [];
}

/** Creates a household and makes the caller its admin. Returns the new id. */
export async function createHousehold(name: string): Promise<string> {
    const { data, error } = await supabase.rpc('create_household', {
        household_name: name,
    });
    if (error) throw error;
    // The new household must be in the list before the app opens it
    await queryClient.invalidateQueries({ queryKey: ['households'] });
    return data as string;
}
