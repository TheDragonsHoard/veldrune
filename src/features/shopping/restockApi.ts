import type { Json } from '../../lib/database.types';
import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';

/**
 * Putting a shopping trip away into the pantry (pantry_restock_phase25.sql).
 * The database suggests where each checked-off item goes; the person confirms.
 */

/**
 * 'add'     adds suggested_amount (in pantry_unit) to the matching pantry item
 * 'confirm' a pantry item matches, but the amounts don't compare, so the person says how much
 * 'new'     nothing matches; becomes a new pantry item
 */
export type RestockStatus = 'add' | 'confirm' | 'new';

export interface RestockSuggestion {
    shopping_item_id: string;
    item_name: string;
    quantity: string | null;
    pantry_item_id: string | null;
    pantry_name: string | null;
    pantry_unit: string | null;
    pantry_quantity: number | null;
    suggested_amount: number | null;
    new_unit: string | null;
    status: RestockStatus;
}

export interface RestockEntry {
    shopping_item_id: string;
    /** True to mark it put away without adding it, for things the pantry doesn't track. */
    skip?: boolean;
    pantry_item_id?: string | null;
    amount?: number;
    name?: string;
    unit?: string;
    location?: 'pantry' | 'fridge' | 'freezer';
}

export async function planRestock(householdId: string): Promise<RestockSuggestion[]> {
    const { data, error } = await supabase.rpc('plan_restock', { hid: householdId });
    if (error) throw error;
    return (data ?? []) as RestockSuggestion[];
}

/** Puts the confirmed items away. Returns how many went into the pantry. */
export async function restockFromShopping(householdId: string, entries: RestockEntry[]): Promise<number> {
    const { data, error } = await supabase.rpc('restock_from_shopping', {
        hid: householdId,
        // Sent as jsonb; the function reads each field by name
        entries: entries as unknown as Json,
    });
    if (error) throw error;
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pantry', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['shopping', householdId] }),
    ]);
    return (data as number) ?? 0;
}
