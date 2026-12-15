import { asRows, jsonObject } from '../../lib/sql';
import { supabase } from '../../lib/supabase';

/*
  The admin Prices page's data (price_observations_phase83, store_usage_phase85).

  Every read is a function that checks is_platform_admin() and answers nothing
  to anyone else. The functions apply the 10-household minimum themselves, so no
  row this page receives covers fewer than 10 households; shared store feeds and
  uploaded flyers, which belong to no household, are shown as they are.
*/

export interface AdminPriceStatus {
    min_households: number;
    hold_change_percent: number;
    hold_window_days: number;
    drop_percent: number;
    drop_window_days: number;
    observation_months: number | null;
    observations: number;
    history_rows: number;
    waiting: number;
    rebuilds_waiting: number;
    held_for_admin: number;
    oldest_observation: string | null;
}

export interface AdminOfferSource {
    source: string;
    /** Household runs only, from fewer households than the minimum: nothing to show. */
    suppressed: boolean;
    last_run_at: string | null;
    last_finished_at: string | null;
    last_offers_found: number | null;
    last_error: string | null;
    runs_7d: number;
    failed_7d: number;
    /** Null when under the minimum, or when only shared feeds ran. */
    households_7d: number | null;
    offers_current: number;
}

export interface AdminPriceTrend {
    store_name: string | null;
    item_key: string;
    unit: string;
    observations: number;
    /** 0 for a shared feed, which belongs to no household. */
    households: number;
    first_cents: number;
    last_cents: number;
    low_cents: number;
    high_cents: number;
    change_percent: number | null;
    real_drops: number;
    first_seen: string;
    last_seen: string;
}

export interface AdminHeldPrice {
    observation_id: number;
    observed_on: string;
    source: string;
    store_name: string | null;
    product_name: string;
    unit: string;
    price_cents: number;
    previous_cents: number | null;
    quality_reason: string | null;
}

export interface AdminAnalyticsRun {
    id: number;
    job: string;
    started_at: string;
    finished_at: string | null;
    rows_read: number;
    rows_written: number;
    rows_held: number;
    error: string | null;
    detail: Record<string, unknown> | null;
}

export interface AdminStoreUsage {
    week_start: string;
    store_name: string;
    /** A kind of item, or 'All kinds' for the store's own total that week. */
    department: string;
    households: number;
    purchases: number;
}

export interface AdminPricesData {
    status: AdminPriceStatus | null;
    sources: AdminOfferSource[];
    held: AdminHeldPrice[];
    runs: AdminAnalyticsRun[];
}

/** The page's settings line, sources, held prices and the latest job runs, in one go. */
export async function fetchAdminPrices(): Promise<AdminPricesData> {
    const [status, sources, held, runs] = await Promise.all([
        supabase.rpc('admin_analytics_status'),
        supabase.rpc('admin_offer_sources'),
        supabase.rpc('admin_held_prices', { limit_input: 100 }),
        supabase.rpc('admin_analytics_runs', { limit_input: 20 }),
    ]);
    if (status.error) throw status.error;
    if (sources.error) throw sources.error;
    if (held.error) throw held.error;
    if (runs.error) throw runs.error;
    const settings = jsonObject(status.data);
    return {
        status: settings && 'min_households' in settings ? (settings as unknown as AdminPriceStatus) : null,
        sources: asRows<AdminOfferSource>(sources.data),
        held: asRows<AdminHeldPrice>(held.data),
        runs: asRows<AdminAnalyticsRun>(runs.data),
    };
}

/** Price totals over the last `days`, biggest moves first. */
export async function fetchAdminPriceTrends(days: number): Promise<AdminPriceTrend[]> {
    const { data, error } = await supabase.rpc('admin_price_trends', { days_input: days });
    if (error) throw error;
    return asRows<AdminPriceTrend>(data);
}

/** Households and purchases per store, week and kind of item, over the last `weeks`. */
export async function fetchAdminStoreUsage(weeks: number): Promise<AdminStoreUsage[]> {
    const { data, error } = await supabase.rpc('admin_store_usage', { weeks_input: weeks });
    if (error) throw error;
    return asRows<AdminStoreUsage>(data);
}

/** Keep or reject a held shared price; the reason goes to the audit log first. */
export async function adminReviewPrice(price: AdminHeldPrice, decision: 'ok' | 'rejected', reason: string) {
    const { error } = await supabase.rpc('admin_review_price', {
        observation_input: price.observation_id,
        observed_on_input: price.observed_on,
        decision_input: decision,
        reason_input: reason.trim(),
    });
    if (error) throw error;
}

/** One analyst view for a download: at most 50,000 rows, newest first. Needs a written reason, logged as 'prices.export'. */
export async function fetchAnalystExport(
    dataset: string,
    days: number,
    reason: string,
): Promise<{ rows: Record<string, unknown>[]; capped: boolean }> {
    const { data, error } = await supabase.rpc('admin_analyst_export', {
        dataset_input: dataset,
        days_input: days,
        reason_input: reason.trim(),
    });
    if (error) throw error;
    const answer = jsonObject(data);
    return { rows: asRows<Record<string, unknown>>(answer.rows), capped: answer.capped === true };
}
