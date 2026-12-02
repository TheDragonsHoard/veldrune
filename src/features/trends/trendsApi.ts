import { useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import type { TrendBill, TrendCook, TrendPurchase, TrendUse } from './trendsMath';

/** How far back trends look. */
export const TREND_MONTHS = 12;

export interface TrendData {
    purchases: TrendPurchase[];
    bills: TrendBill[];
    cooks: TrendCook[];
    uses: TrendUse[];
}

function windowStart(): Date {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth() - (TREND_MONTHS - 1), 1);
}

/**
 * A year of the household's purchases (list items and receipts), budget bills,
 * and recipes made with what they used. Row-level security limits it to what the
 * viewer may see.
 */
export async function fetchTrendData(householdId: string): Promise<TrendData> {
    const since = windowStart();
    const sinceDay = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, '0')}-01`;
    const today = new Date();
    const todayDay = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const [prices, charges, cooks] = await Promise.all([
        supabase
            .from('shopping_prices')
            .select('item_key, item_name, store_id, quantity, price_cents, coupon_cents, recorded_at, receipt_id, shopping_item_id')
            .eq('household_id', householdId)
            .gte('recorded_at', since.toISOString())
            // A receipt replaces list prices from that trip (receipts_phase31.sql)
            .is('replaced_by_receipt', null)
            .order('recorded_at', { ascending: false }),
        supabase
            .from('budget_charges')
            .select('category, amount_cents, due_on')
            .eq('household_id', householdId)
            .eq('kind', 'bill')
            .gte('due_on', sinceDay)
            .lte('due_on', todayDay),
        supabase
            .from('pantry_cooks')
            .select('recipe_title, cooked_at, pantry_usage(item_name)')
            .eq('household_id', householdId)
            .is('undone_at', null)
            .gte('cooked_at', since.toISOString()),
    ]);
    if (prices.error) throw prices.error;
    if (charges.error) throw charges.error;
    if (cooks.error) throw cooks.error;

    // A price changed after checking off is recorded again; only the newest counts
    const seen = new Set<string>();
    const purchases = ((prices.data ?? []) as (TrendPurchase & { shopping_item_id: string | null })[]).filter((p) => {
        if (!p.shopping_item_id) return true;
        if (seen.has(p.shopping_item_id)) return false;
        seen.add(p.shopping_item_id);
        return true;
    });

    type CookRow = TrendCook & { pantry_usage: { item_name: string }[] };
    const cookRows = (cooks.data ?? []) as unknown as CookRow[];
    return {
        purchases,
        bills: (charges.data ?? []) as TrendBill[],
        cooks: cookRows.map(({ recipe_title, cooked_at }) => ({ recipe_title, cooked_at })),
        uses: cookRows.flatMap((c) => c.pantry_usage.map((u) => ({ item_name: u.item_name, cooked_at: c.cooked_at }))),
    };
}

export function useTrendData(householdId: string) {
    const load = useCallback(() => fetchTrendData(householdId), [householdId]);
    return useAsyncData(['trends', householdId], load);
}
