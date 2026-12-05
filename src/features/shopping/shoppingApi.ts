import { supabase } from '../../lib/supabase';
import { fetchMyPersonId } from '../calendar/calendarApi';

export interface Store {
    id: string;
    name: string;
    created_by: string | null;
}

export interface ShoppingItem {
    id: string;
    store_id: string | null;
    name: string;
    quantity: string | null;
    notes: string | null;
    added_by: string | null;
    checked_at: string | null;
    /** The line's price as listed, in cents. */
    price_cents: number | null;
    /** True when the app filled in the price from what the household paid before. */
    price_is_estimate: boolean;
    coupon_note: string | null;
    /** What the coupon takes off, in cents. */
    coupon_cents: number | null;
    /** Last day the coupon is good, as YYYY-MM-DD. */
    coupon_expires_on: string | null;
    /** Set once a checked-off item has been put away in the pantry, or left out. */
    restocked_at: string | null;
}

export interface ItemPricing {
    priceCents: number | null;
    couponCents: number | null;
    couponNote: string | null;
    couponExpiresOn: string | null;
}

export interface NewShoppingItem {
    householdId: string;
    name: string;
    quantity: string | null;
    notes: string | null;
    storeId: string | null;
}

export async function fetchStores(householdId: string): Promise<Store[]> {
    const { data, error } = await supabase
        .from('stores')
        .select('id, name, created_by')
        .eq('household_id', householdId)
        .order('name');
    if (error) throw error;
    return (data ?? []) as Store[];
}

export async function addStore(householdId: string, name: string): Promise<void> {
    const personId = await fetchMyPersonId();
    const { error } = await supabase.from('stores').insert({
        household_id: householdId,
        name: name.trim(),
        created_by: personId,
    });
    if (error) {
        if (error.code === '23505') throw new Error('You already have a store with that name.');
        throw error;
    }
}

export async function deleteStore(storeId: string): Promise<void> {
    const { error } = await supabase.from('stores').delete().eq('id', storeId);
    if (error) throw error;
}

export async function fetchShoppingItems(householdId: string): Promise<ShoppingItem[]> {
    const { data, error } = await supabase
        .from('shopping_items')
        .select(
            'id, store_id, name, quantity, notes, added_by, checked_at, price_cents, price_is_estimate, coupon_note, coupon_cents, coupon_expires_on, restocked_at',
        )
        .eq('household_id', householdId)
        .order('created_at');
    if (error) throw error;
    return (data ?? []) as ShoppingItem[];
}

export async function addShoppingItem(input: NewShoppingItem): Promise<void> {
    const personId = await fetchMyPersonId();
    const { error } = await supabase.from('shopping_items').insert({
        household_id: input.householdId,
        name: input.name.trim(),
        quantity: input.quantity,
        notes: input.notes,
        store_id: input.storeId,
        added_by: personId,
    });
    if (error) throw error;
}

/** `at` is when it was ticked; a tick made offline is sent later with its own time. */
export async function setItemChecked(itemId: string, checked: boolean, at = new Date().toISOString()): Promise<void> {
    const personId = checked ? await fetchMyPersonId() : null;
    const { error } = await supabase
        .from('shopping_items')
        .update({
            checked_at: checked ? at : null,
            checked_by: personId,
        })
        .eq('id', itemId);
    if (error) throw error;
}

/**
 * Sets an item's price, coupon and store. A price saved here is one someone
 * entered, so it stops being an estimate; once the item is checked off, the database
 * remembers it for estimating next time (shopping_prices_phase22.sql). A null store
 * leaves the item under No store.
 */
export async function setItemPricing(
    itemId: string,
    pricing: ItemPricing,
    storeId: string | null,
): Promise<void> {
    const { error } = await supabase
        .from('shopping_items')
        .update({
            store_id: storeId,
            price_cents: pricing.priceCents,
            price_is_estimate: false,
            coupon_cents: pricing.couponCents,
            coupon_note: pricing.couponNote,
            coupon_expires_on: pricing.couponExpiresOn,
        })
        .eq('id', itemId);
    if (error) throw error;
}

export async function deleteShoppingItem(itemId: string): Promise<void> {
    const { error } = await supabase.from('shopping_items').delete().eq('id', itemId);
    if (error) throw error;
}

/** Tables whose changes affect the shopping list. Published by realtime_shopping_phase27.sql. */
const LIVE_TABLES = ['shopping_items', 'stores'] as const;

/**
 * Calls onChange whenever the household's shopping list may have changed: an item
 * added, checked off, priced, put away or removed, or a store added or removed.
 * Inserts and updates are filtered to the household. Deletes can't be filtered by
 * Realtime, so any delete triggers onChange; a reload is cheap. Returns a cleanup function.
 */
export function subscribeToShoppingChanges(householdId: string, onChange: () => void): () => void {
    let channel = supabase.channel(`shopping:${householdId}:${crypto.randomUUID()}`);

    for (const table of LIVE_TABLES) {
        channel = channel
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table, filter: `household_id=eq.${householdId}` },
                onChange,
            )
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table, filter: `household_id=eq.${householdId}` },
                onChange,
            )
            .on('postgres_changes', { event: 'DELETE', schema: 'public', table }, onChange);
    }

    channel.subscribe();
    return () => {
        void supabase.removeChannel(channel);
    };
}

export async function clearCheckedItems(householdId: string): Promise<number> {
    const { data, error } = await supabase.rpc('clear_checked_items', { hid: householdId });
    if (error) throw error;
    return (data as number) ?? 0;
}
