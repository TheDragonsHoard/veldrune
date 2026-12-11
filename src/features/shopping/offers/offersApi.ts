import { useCallback } from 'react';
import { localDay } from '../../../lib/dates';
import { throwFunctionError } from '../../../lib/functionError';
import { queryClient } from '../../../lib/queryClient';
import { asRows } from '../../../lib/sql';
import { supabase } from '../../../lib/supabase';
import { useAsyncData } from '../../../lib/useAsyncData';
import { removeFlyerPhoto } from './flyerUpload';
import type { FlyerLine } from './parseFlyer';
import type { Offer, PriceChange, PricePoint, PurchaseTrend } from './offerMath';

/*
  The Offers tab's data (offers build, part 3). Reads go straight to the
  database through row-level security and its functions; every write of an
  offer goes through the offer-sources Edge Function, which runs the adapters
  on the server. Nothing here holds a secret.
*/

export interface FlyerUpload {
    id: string;
    store_label: string | null;
    valid_from: string | null;
    valid_to: string | null;
    offers_saved: number;
    uploaded_by: string | null;
    created_at: string;
    /** The photo in the private flyer-uploads bucket; null when the prices were typed in. */
    storage_path: string | null;
}

export interface OfferSettings {
    trend_days: number;
    flyer_retention_days: number;
}

export const DEFAULT_OFFER_SETTINGS: OfferSettings = { trend_days: 90, flyer_retention_days: 30 };
export const RETENTION_CHOICES = [0, 7, 30, 90] as const;

export interface OffersData {
    offers: Offer[];
    uploads: FlyerUpload[];
    settings: OfferSettings;
    changes: PriceChange[];
    trends: PurchaseTrend[];
}

const OFFER_COLUMNS =
    'id, household_id, source, retail_store_id, store_label, product_name, item_key, price_cents, unit, starts_on, ends_on, upload_id, created_by';

export async function fetchOffers(householdId: string): Promise<OffersData> {
    const today = localDay();
    const [offers, uploads, settings] = await Promise.all([
        supabase
            .from('offers')
            .select(OFFER_COLUMNS)
            // The household's own and shared feeds; row-level security holds the rest back
            .or(`household_id.eq.${householdId},household_id.is.null`)
            .or(`ends_on.is.null,ends_on.gte.${today}`)
            .order('product_name'),
        supabase
            .from('flyer_uploads')
            .select('id, store_label, valid_from, valid_to, offers_saved, uploaded_by, created_at, storage_path')
            .eq('household_id', householdId)
            .order('created_at', { ascending: false })
            .limit(20),
        supabase
            .from('offer_settings')
            .select('trend_days, flyer_retention_days')
            .eq('household_id', householdId)
            .maybeSingle(),
    ]);
    if (offers.error) throw offers.error;
    if (uploads.error) throw uploads.error;
    if (settings.error) throw settings.error;
    const chosen = settings.data ?? DEFAULT_OFFER_SETTINGS;

    const [changes, trends] = await Promise.all([
        supabase.rpc('price_changes', { hid: householdId, days_input: chosen.trend_days }),
        supabase.rpc('purchase_trends', { hid: householdId, days_input: chosen.trend_days }),
    ]);
    if (changes.error) throw changes.error;
    if (trends.error) throw trends.error;

    return {
        offers: asRows<Offer>(offers.data),
        uploads: uploads.data ?? [],
        settings: chosen,
        changes: asRows<PriceChange>(changes.data),
        trends: asRows<PurchaseTrend>(trends.data),
    };
}

/** The household's current offers, uploads, settings, price changes and buying rhythm. */
export function useOffers(householdId: string) {
    const load = useCallback(() => fetchOffers(householdId), [householdId]);
    return useAsyncData(['offers', householdId], load);
}

/** After any change to offers: the tab, the list (offer links and estimates) and the charts. */
export async function refreshOffers(householdId: string): Promise<void> {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['offers', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['shopping', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['price-history', householdId] }),
    ]);
}

/** One tap: the offer goes on the list with its price and a link back. Returns the list item. */
export async function addOfferToList(householdId: string, offerId: string): Promise<string> {
    const { data, error } = await supabase.rpc('add_offer_to_list', {
        household_id_input: householdId,
        offer_id_input: offerId,
    });
    if (error) throw error;
    return data as string;
}

export interface TypedOffer {
    product: string;
    priceCents: number;
    unit: string;
    startsOn: string | null;
    endsOn: string | null;
}

interface SaveAnswer {
    saved: number;
    skipped: number;
    uploadId: string | null;
}

async function callOfferSources(body: Record<string, unknown>): Promise<SaveAnswer> {
    const { data, error } = await supabase.functions.invoke('offer-sources', { body });
    if (error) await throwFunctionError(error);
    return data as SaveAnswer;
}

/** Deals a member typed in, at one store (the manual adapter). */
export function saveTypedOffers(householdId: string, storeId: string | null, storeName: string | null, offers: TypedOffer[]) {
    return callOfferSources({ action: 'save', source: 'manual', householdId, storeId, storeName, offers });
}

/** The prices a member checked from a flyer read on their phone (the flyer adapter). */
export function saveFlyerOffers(input: {
    householdId: string;
    storeId: string | null;
    storeName: string | null;
    validFrom: string | null;
    validTo: string | null;
    linesRead: number;
    /** Where the flyer's photo sits in the household's folder, or null when typed in. */
    storagePath: string | null;
    lines: FlyerLine[];
}) {
    return callOfferSources({ action: 'save', source: 'flyer_upload', ...input });
}

export async function deleteOffer(householdId: string, offerId: string): Promise<void> {
    const { error } = await supabase.rpc('delete_household_offer', {
        household_id_input: householdId,
        offer_id_input: offerId,
    });
    if (error) throw error;
}

export async function deleteFlyerUpload(householdId: string, uploadId: string, storagePath: string | null): Promise<number> {
    // The photo first: if it won't go, the row stays, so nothing points at a
    // file no one can delete any more
    if (storagePath) await removeFlyerPhoto(storagePath);
    const { data, error } = await supabase.rpc('delete_flyer_upload', {
        household_id_input: householdId,
        upload_id_input: uploadId,
    });
    if (error) throw error;
    return data ?? 0;
}

// ---------- Counting the household in Veldrune's totals ----------

/** Whether the household is counted in the platform's totals; on unless a Host turned it off. */
export async function fetchCountInTotals(householdId: string): Promise<boolean> {
    const { data, error } = await supabase
        .from('offer_settings')
        .select('count_in_totals')
        .eq('household_id', householdId)
        .maybeSingle();
    if (error) throw error;
    return data?.count_in_totals ?? true;
}

export function useCountInTotals(householdId: string) {
    const load = useCallback(() => fetchCountInTotals(householdId), [householdId]);
    return useAsyncData(['count-in-totals', householdId], load);
}

/** The Host's switch (set_count_in_totals). Price totals follow at once; store counts from the next Monday. */
export async function saveCountInTotals(householdId: string, count: boolean): Promise<void> {
    const { error } = await supabase.rpc('set_count_in_totals', { household_id_input: householdId, count_input: count });
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: ['count-in-totals', householdId] });
}

/** The Host's trend window and how long typed deals and flyers are kept. */
export async function saveOfferSettings(householdId: string, settings: OfferSettings): Promise<void> {
    const { error } = await supabase.rpc('set_offer_settings', {
        household_id_input: householdId,
        trend_days_input: settings.trend_days,
        retention_days_input: settings.flyer_retention_days,
    });
    if (error) throw error;
}

// ---------- One item's price history ----------

export async function fetchItemPriceHistory(householdId: string, itemName: string, days: number): Promise<PricePoint[]> {
    const { data, error } = await supabase.rpc('item_price_history', {
        hid: householdId,
        item_input: itemName,
        days_input: days,
    });
    if (error) throw error;
    return asRows<PricePoint>(data);
}

/** An item's prices for the chart. The key carries the item and range, so each chart is its own copy. */
export function useItemPriceHistory(householdId: string, itemName: string, days: number, enabled: boolean) {
    const load = useCallback(() => fetchItemPriceHistory(householdId, itemName, days), [householdId, itemName, days]);
    return useAsyncData(['price-history', householdId, itemName.trim().toLowerCase(), days], load, undefined, { enabled });
}

/** Keep or drop a price the household's own history held back as unusual. */
export async function reviewHeldPrice(
    householdId: string,
    point: Pick<PricePoint, 'observation_id' | 'observed_on'>,
    decision: 'ok' | 'rejected',
): Promise<void> {
    const { error } = await supabase.rpc('review_household_price', {
        household_id_input: householdId,
        observation_input: point.observation_id,
        observed_on_input: point.observed_on,
        decision_input: decision,
    });
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: ['price-history', householdId] });
}
