import { useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import type { StockRow } from './stockMath';

/*
  Kroger's stock level for the household's watched items, per store
  (kroger_stock_phase75). find-deals writes it with the daily deals look, so
  the list only ever reads it; refreshDeals() drops this cache after Check now.
*/
export function useItemStock(householdId: string) {
    const load = useCallback(async (): Promise<StockRow[]> => {
        const { data, error } = await supabase
            .from('store_stock')
            .select('location_id, item_key, stock_level, product_name, checked_at')
            .eq('household_id', householdId);
        if (error) throw error;
        return (data ?? []) as StockRow[];
    }, [householdId]);
    return useAsyncData(['stock', householdId], load, undefined, { staleTime: 60_000 }).data ?? [];
}
