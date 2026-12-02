import { supabase } from '../../lib/supabase';
import { latestPerItem, type Purchase } from './spending';

/**
 * Loads spending: the prices remembered when items with an entered price are
 * checked off (shopping_prices; see shopping_spending_phase26.sql). The maths that
 * groups it lives in spending.ts.
 */

/** The last twelve months of purchases, newest first, each counted once. */
export async function fetchPurchases(householdId: string): Promise<Purchase[]> {
    const since = new Date();
    since.setMonth(since.getMonth() - 12, 1);
    since.setHours(0, 0, 0, 0);

    const { data, error } = await supabase
        .from('shopping_prices')
        .select('id, shopping_item_id, item_name, quantity, store_id, price_cents, coupon_cents, recorded_at')
        .eq('household_id', householdId)
        .gte('recorded_at', since.toISOString())
        // List prices a receipt replaced (receipts_phase31.sql): the receipt counts instead
        .is('replaced_by_receipt', null)
        .order('recorded_at', { ascending: false });
    if (error) throw error;

    return latestPerItem((data ?? []) as Purchase[]);
}
