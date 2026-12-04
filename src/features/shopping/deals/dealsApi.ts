import { FunctionsHttpError } from '@supabase/supabase-js';
import { useCallback } from 'react';
import { queryClient } from '../../../lib/queryClient';
import { supabase } from '../../../lib/supabase';
import { useAsyncData } from '../../../lib/useAsyncData';
import { fetchMyPersonId } from '../../calendar/calendarApi';
import { itemKey, type Deal, type DealReason, type PricePaid } from './dealMath';

/** What find-deals watches for a household (deals_phase38.sql watched_items()). */
export interface WatchedItem {
    item_key: string;
    item_name: string;
    reason: DealReason;
    barcode: string | null;
}

export interface DealWatch {
    id: string;
    name: string;
    item_key: string;
}

export interface DealRun {
    last_run_at: string | null;
    items_checked: number;
    sources: string[];
    last_error: string | null;
}

export interface DealSettings {
    kroger_location_id: string | null;
    kroger_store_label: string | null;
}

export interface DealsData {
    deals: Deal[];
    watched: WatchedItem[];
    watches: DealWatch[];
    run: DealRun | null;
    settings: DealSettings | null;
    /** Price history for the watched items, for where each is usually cheapest. */
    prices: PricePaid[];
}

const HISTORY_DAYS = 180;

export async function fetchDeals(householdId: string): Promise<DealsData> {
    const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
    const [deals, watched, watches, run, settings, prices] = await Promise.all([
        supabase
            .from('deals')
            .select('id, item_key, item_name, reason, source, product_name, brand, size, store_label, sale_cents, regular_cents, seen_on, link')
            .eq('household_id', householdId),
        supabase.rpc('watched_items', { household_id_input: householdId }),
        supabase.from('deal_watches').select('id, name, item_key').eq('household_id', householdId).order('name'),
        supabase.from('deal_runs').select('last_run_at, items_checked, sources, last_error').eq('household_id', householdId).maybeSingle(),
        supabase.from('deal_settings').select('kroger_location_id, kroger_store_label').eq('household_id', householdId).maybeSingle(),
        supabase
            .from('shopping_prices')
            .select('item_key, store_id, price_cents, coupon_cents, recorded_at')
            .eq('household_id', householdId)
            .is('replaced_by_receipt', null)
            .gte('recorded_at', since),
    ]);
    for (const r of [deals, watched, watches, run, settings, prices]) if (r.error) throw r.error;
    return {
        deals: (deals.data ?? []) as Deal[],
        watched: (watched.data ?? []) as WatchedItem[],
        watches: watches.data ?? [],
        run: run.data,
        settings: settings.data,
        prices: prices.data ?? [],
    };
}

export function useDeals(householdId: string) {
    const load = useCallback(() => fetchDeals(householdId), [householdId]);
    return useAsyncData(['deals', householdId], load);
}

/** Just the deals, for the "on sale" line on the shopping list. */
export function useSaleTags(householdId: string, staleTime = 0) {
    const load = useCallback(async () => {
        const { data, error } = await supabase
            .from('deals')
            .select('id, item_key, item_name, reason, source, product_name, brand, size, store_label, sale_cents, regular_cents, seen_on, link')
            .eq('household_id', householdId);
        if (error) throw error;
        return (data ?? []) as Deal[];
    }, [householdId]);
    return useAsyncData(['deals', householdId, 'tags'], load, undefined, { staleTime }).data;
}

export function refreshDeals(householdId: string): Promise<void> {
    return queryClient.invalidateQueries({ queryKey: ['deals', householdId] });
}

export async function pinItem(householdId: string, name: string): Promise<void> {
    const createdBy = await fetchMyPersonId();
    const trimmed = name.trim();
    const { error } = await supabase
        .from('deal_watches')
        .insert({ household_id: householdId, name: trimmed, item_key: itemKey(trimmed), created_by: createdBy });
    if (error) {
        if (error.code === '23505') throw new Error(`${trimmed} is already being watched.`);
        throw error;
    }
}

export async function unpinItem(watchId: string): Promise<void> {
    const { error } = await supabase.from('deal_watches').delete().eq('id', watchId);
    if (error) throw error;
}

export async function setDealStore(householdId: string, locationId: string | null, label: string | null): Promise<void> {
    const { error } = await supabase.rpc('set_deal_store', {
        household_id_input: householdId,
        location_id_input: locationId ?? '',
        label_input: label ?? '',
    });
    if (error) throw error;
}

// ---------- The find-deals Edge Function ----------

async function callFindDeals<T>(body: Record<string, unknown>): Promise<T> {
    const { data, error } = await supabase.functions.invoke<T>('find-deals', { body });
    if (error) {
        if (error instanceof FunctionsHttpError) {
            const detail = (await error.context.json().catch(() => null)) as { error?: string } | null;
            throw new Error(detail?.error ?? error.message);
        }
        throw error;
    }
    return data as T;
}

/** Whether Kroger's free API has been set up (its keys are in the function's secrets). */
export function useDealSources() {
    const load = useCallback(() => callFindDeals<{ kroger: boolean }>({ action: 'status' }), []);
    return useAsyncData(['deal-sources'], load, undefined, { staleTime: 60 * 60_000 });
}

export interface KrogerStore {
    id: string;
    label: string;
}

export async function findKrogerStores(zip: string): Promise<KrogerStore[]> {
    const { stores } = await callFindDeals<{ stores: KrogerStore[] }>({ action: 'locations', zip });
    return stores;
}

export interface CheckResult {
    fresh?: boolean;
    checked?: number;
    found?: number;
    error?: string | null;
}

/** Look for deals now. A household can ask at most every ten minutes. */
export async function checkDealsNow(householdId: string): Promise<CheckResult> {
    const result = await callFindDeals<CheckResult>({ action: 'check', householdId });
    await refreshDeals(householdId);
    return result;
}
