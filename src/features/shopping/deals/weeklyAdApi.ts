import { FunctionsHttpError } from '@supabase/supabase-js';
import { useCallback } from 'react';
import { queryClient } from '../../../lib/queryClient';
import { supabase } from '../../../lib/supabase';
import { useAsyncData } from '../../../lib/useAsyncData';

/** The departments, in order (one list, shared with find-deals). */
export { AD_DEPARTMENTS } from '../../../../supabase/functions/_shared/weeklyAd.ts';

/** One sale item at the household's Kroger (weekly_ad_phase44.sql). */
export interface AdItem {
    id: string;
    product_id: string;
    department: string;
    name: string;
    brand: string | null;
    size: string | null;
    sale_cents: number;
    regular_cents: number;
    image_url: string | null;
    link: string | null;
}

export interface AdRun {
    ad_run_at: string | null;
    ad_location_id: string | null;
    ad_store_label: string | null;
    ad_items: number;
    ad_error: string | null;
}

export interface WeeklyAd {
    items: AdItem[];
    run: AdRun | null;
    /** The store the Host picked on the Deals tab, which may be newer than the ad. */
    locationId: string | null;
    storeLabel: string | null;
}

export async function fetchWeeklyAd(householdId: string): Promise<WeeklyAd> {
    const [items, run, settings] = await Promise.all([
        supabase
            .from('weekly_ad_items')
            .select('id, product_id, department, name, brand, size, sale_cents, regular_cents, image_url, link')
            .eq('household_id', householdId)
            .limit(2000),
        supabase.from('deal_runs').select('ad_run_at, ad_location_id, ad_store_label, ad_items, ad_error').eq('household_id', householdId).maybeSingle(),
        supabase.from('deal_settings').select('kroger_location_id, kroger_store_label').eq('household_id', householdId).maybeSingle(),
    ]);
    for (const r of [items, run, settings]) if (r.error) throw r.error;
    return {
        items: items.data ?? [],
        run: run.data,
        locationId: settings.data?.kroger_location_id ?? null,
        storeLabel: settings.data?.kroger_store_label ?? null,
    };
}

export function useWeeklyAd(householdId: string) {
    const load = useCallback(() => fetchWeeklyAd(householdId), [householdId]);
    return useAsyncData(['weekly-ad', householdId], load);
}

export interface AdResult {
    fresh?: boolean;
    skipped?: boolean;
    items?: number;
    failed?: number;
    error?: string | null;
}

/** Fetch this week's sales now. A household can ask at most once an hour. */
export async function refreshWeeklyAd(householdId: string): Promise<AdResult> {
    const { data, error } = await supabase.functions.invoke<AdResult>('find-deals', { body: { action: 'ad', householdId } });
    if (error) {
        if (error instanceof FunctionsHttpError) {
            const detail = (await error.context.json().catch(() => null)) as { error?: string } | null;
            throw new Error(detail?.error ?? error.message);
        }
        throw error;
    }
    await queryClient.invalidateQueries({ queryKey: ['weekly-ad', householdId] });
    return data ?? {};
}
