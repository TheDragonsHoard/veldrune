import { FunctionsHttpError } from '@supabase/supabase-js';
import { useCallback, useEffect } from 'react';
import { queryClient } from '../../../lib/queryClient';
import { supabase } from '../../../lib/supabase';
import { useAsyncData } from '../../../lib/useAsyncData';

/** One store's flyer, as flipp-flyers saved it (flipp_flyers_phase68.sql). */
export interface Flyer {
    flyerId: number;
    merchant: string;
    merchantLogo: string | null;
    thumbnail: string | null;
    validFrom: string | null;
    validTo: string | null;
    itemCount: number;
}

/** One priced item cut from a flyer. */
export interface FlyerItem {
    itemId: number;
    flyerId: number;
    name: string;
    brand: string | null;
    priceCents: number;
    imageUrl: string | null;
}

/** A store the household asked for that Flipp doesn't list (flipp_stores_phase69). */
export interface StoreRequest {
    merchant: string;
    note: string | null;
    at: string;
}

export interface FlippRun {
    at: string | null;
    flyers: number;
    items: number;
    error: string | null;
}

export interface FlippData {
    /** Off until the Host turns it on: no ZIP leaves Veldrune before that. */
    enabled: boolean;
    /** The postal code Flipp is asked about (the Host's, or the garden's). */
    zip: string | null;
    /** The flyer stores the household chose; empty means every grocery flyer. */
    merchants: string[];
    flyers: Flyer[];
    items: FlyerItem[];
    requests: StoreRequest[];
    run: FlippRun;
}

export async function fetchFlipp(householdId: string): Promise<FlippData> {
    const [settings, flyers, items, requests, run] = await Promise.all([
        supabase.from('flipp_settings').select('enabled, zip, merchants').eq('household_id', householdId).maybeSingle(),
        supabase
            .from('flipp_flyers')
            .select('flyer_id, merchant, merchant_logo, thumbnail, valid_from, valid_to, item_count')
            .eq('household_id', householdId)
            .order('item_count', { ascending: false }),
        supabase
            .from('flipp_items')
            .select('item_id, flyer_id, name, brand, price_cents, image_url')
            .eq('household_id', householdId)
            .order('price_cents', { ascending: true })
            .limit(4000),
        supabase
            .from('flipp_store_requests')
            .select('merchant, note, created_at')
            .eq('household_id', householdId)
            .order('created_at', { ascending: false }),
        supabase
            .from('deal_runs')
            .select('flipp_run_at, flipp_flyers, flipp_items, flipp_error')
            .eq('household_id', householdId)
            .maybeSingle(),
    ]);
    for (const response of [settings, flyers, items, requests, run]) if (response.error) throw response.error;

    return {
        enabled: Boolean(settings.data?.enabled),
        zip: settings.data?.zip ?? null,
        merchants: (settings.data?.merchants as string[] | null) ?? [],
        flyers: (flyers.data ?? []).map((row) => ({
            flyerId: row.flyer_id,
            merchant: row.merchant,
            merchantLogo: row.merchant_logo,
            thumbnail: row.thumbnail,
            validFrom: row.valid_from,
            validTo: row.valid_to,
            itemCount: row.item_count,
        })),
        items: (items.data ?? []).map((row) => ({
            itemId: row.item_id,
            flyerId: row.flyer_id,
            name: row.name,
            brand: row.brand,
            priceCents: row.price_cents,
            imageUrl: row.image_url,
        })),
        requests: (requests.data ?? []).map((row) => ({
            merchant: row.merchant,
            note: row.note,
            at: row.created_at,
        })),
        run: {
            at: run.data?.flipp_run_at ?? null,
            flyers: run.data?.flipp_flyers ?? 0,
            items: run.data?.flipp_items ?? 0,
            error: run.data?.flipp_error ?? null,
        },
    };
}

export function useFlipp(householdId: string) {
    const load = useCallback(() => fetchFlipp(householdId), [householdId]);
    return useAsyncData(['flipp', householdId], load);
}

/** Drops the shared copy, so the tab re-reads what the function just saved. */
export function refreshFlipp(householdId: string) {
    void queryClient.invalidateQueries({ queryKey: ['flipp', householdId] });
}

export interface FlippResult {
    enabled?: boolean;
    flyers?: number;
    items?: number;
    skipped?: boolean;
    error?: string | null;
}

async function invokeFlipp(body: Record<string, unknown>): Promise<FlippResult> {
    const { data, error } = await supabase.functions.invoke<FlippResult>('flipp-flyers', { body });
    if (error) {
        if (error instanceof FunctionsHttpError) {
            const detail = (await error.context.json().catch(() => null)) as { error?: string } | null;
            throw new Error(detail?.error ?? error.message);
        }
        throw error;
    }
    return data ?? {};
}

/** Turn flyers on or off (the Host; the database checks it too). */
export async function setFlyers(householdId: string, enabled: boolean, zip?: string) {
    const result = await invokeFlipp({ action: 'set', householdId, enabled, zip: zip ?? '' });
    refreshFlipp(householdId);
    return result;
}

/** Look for flyers near the household now: twice an hour, per person. */
export async function refreshFlyers(householdId: string) {
    const result = await invokeFlipp({ action: 'refresh', householdId });
    refreshFlipp(householdId);
    return result;
}

/** The Host picks which of Flipp's stores this household sees (none = all). */
export interface FlippStoreLocation {
    merchant: string;
    store_name: string | null;
    address: string | null;
    postal_code: string | null;
    /** The chain's own id for the branch (Kroger's locationId), when it has one. */
    location_id?: string | null;
    location_label?: string | null;
}

/** The branch each chain means (flipp_store_locations_phase71). */
export async function fetchStoreLocations(householdId: string): Promise<FlippStoreLocation[]> {
    const { data, error } = await supabase
        .from('flipp_store_locations')
        .select('merchant, store_name, address, postal_code, location_id, location_label')
        .eq('household_id', householdId);
    if (error) throw error;
    return (data ?? []) as FlippStoreLocation[];
}

/**
 * The branch a person picked from the chain's own list (kroger_branch_phase72).
 * For Kroger this also sets the store its prices come from, inside the database.
 */
export async function saveFlippBranch(
    householdId: string,
    merchant: string,
    locationId: string,
    locationLabel: string,
): Promise<void> {
    const { error } = await supabase.rpc('set_flipp_branch', {
        p_household: householdId,
        p_merchant: merchant,
        p_location_id: locationId,
        p_location_label: locationLabel,
    });
    if (error) throw error;
}

export async function saveStoreLocation(
    householdId: string,
    merchant: string,
    location: { storeName: string; address: string; postalCode: string },
): Promise<void> {
    const { error } = await supabase.from('flipp_store_locations').upsert(
        {
            household_id: householdId,
            merchant,
            store_name: location.storeName.trim() || null,
            address: location.address.trim() || null,
            postal_code: location.postalCode.trim() || null,
            updated_at: new Date().toISOString(),
        },
        { onConflict: 'household_id,merchant' },
    );
    if (error) throw error;
}

export async function setFlippStores(householdId: string, merchants: string[]) {
    const { error } = await supabase.rpc('set_flipp_stores', {
        household_id_input: householdId,
        merchants_input: merchants,
    });
    if (error) throw error;
    refreshFlipp(householdId);
}

/**
 * Any member asks for a store Flipp doesn't list. The request is recorded by the
 * function, which also emails the owner the first time a store is asked for
 * (when RESEND_API_KEY and OWNER_EMAIL are set; otherwise it is just recorded).
 */
export async function requestFlippStore(householdId: string, merchant: string, note: string) {
    const { data, error } = await supabase.functions.invoke<{ requested?: boolean; emailed?: boolean }>('flipp-flyers', {
        body: { action: 'request', householdId, merchant, note },
    });
    if (error) {
        if (error instanceof FunctionsHttpError) {
            const detail = (await error.context.json().catch(() => null)) as { error?: string } | null;
            throw new Error(detail?.error ?? error.message);
        }
        throw error;
    }
    refreshFlipp(householdId);
    return data ?? {};
}

/** Households already looked at this session, so opening the tab never loops. */
const opened = new Set<string>();

/**
 * Looks for flyers when the tab is first opened, instead of waiting for the
 * button: once per household a session, and only when what it has is missing
 * or older than the daily job's own 20 hours. A household that asked by hand
 * already has fresh flyers, so nothing happens.
 */
export function useFlyersOnOpen(householdId: string, enabled: boolean, runAt: string | null, hasFlyers: boolean): void {
    useEffect(() => {
        if (!householdId || !enabled) return;
        const lookedRecently = runAt ? Date.now() - new Date(runAt).getTime() < 20 * 60 * 60_000 : false;
        if (hasFlyers && lookedRecently) return;
        if (opened.has(householdId)) return;
        opened.add(householdId);
        refreshFlyers(householdId).catch(() => undefined);
    }, [householdId, enabled, runAt, hasFlyers]);
}
