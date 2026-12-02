import type { Json } from '../../../lib/database.types';
import { queryClient } from '../../../lib/queryClient';
import { sqlNull } from '../../../lib/sql';
import { supabase } from '../../../lib/supabase';
import { timeZone } from '../../budget/budgetApi';

/**
 * Saved receipts (receipts_phase31.sql). Saving turns each item into a
 * remembered price, so it counts in Spending and the budget's Groceries, and
 * replaces list prices from the same store that day so a trip counts once.
 */

export interface SavedReceiptItem {
    name: string;
    quantity: string | null;
    price_cents: number;
    coupon_cents: number;
}

export interface SavedReceipt {
    id: string;
    store_id: string | null;
    store_name: string | null;
    purchased_on: string;
    paid_by: string | null;
    tax_cents: number;
    total_cents: number;
    source: 'device' | 'ai' | 'manual';
    created_by: string | null;
    receipt_items: SavedReceiptItem[];
}

export interface ReceiptInput {
    storeId: string | null;
    storeName: string | null;
    purchasedOn: string;
    paidBy: string | null;
    subtotalCents: number | null;
    taxCents: number;
    totalCents: number;
    source: 'device' | 'ai' | 'manual';
    items: { name: string; quantity: string | null; priceCents: number; couponCents: number }[];
}

export async function fetchReceipts(householdId: string): Promise<SavedReceipt[]> {
    const { data, error } = await supabase
        .from('receipts')
        .select('id, store_id, store_name, purchased_on, paid_by, tax_cents, total_cents, source, created_by, receipt_items(name, quantity, price_cents, coupon_cents)')
        .eq('household_id', householdId)
        .order('purchased_on', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(20);
    if (error) throw error;
    return (data ?? []) as unknown as SavedReceipt[];
}

/** A receipt changes spending, the budget's groceries and price history. */
async function refreshAfterReceipt(householdId: string): Promise<void> {
    await Promise.all(
        ['receipts', 'spending', 'budget-month', 'budget-balances'].map((key) =>
            queryClient.invalidateQueries({ queryKey: [key, householdId] }),
        ),
    );
}

export async function saveReceipt(householdId: string, input: ReceiptInput): Promise<string> {
    const { data, error } = await supabase.rpc('save_receipt', {
        hid: householdId,
        store_input: sqlNull(input.storeId),
        store_name_input: sqlNull(input.storeName),
        purchased_on_input: input.purchasedOn,
        paid_by_input: sqlNull(input.paidBy),
        subtotal_input: sqlNull(input.subtotalCents),
        tax_input: input.taxCents,
        total_input: input.totalCents,
        source_input: input.source,
        items_input: input.items.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            price_cents: i.priceCents,
            coupon_cents: i.couponCents,
        })) as unknown as Json,
        tz_input: timeZone(),
    });
    if (error) throw error;
    await refreshAfterReceipt(householdId);
    return data as string;
}

export async function deleteReceipt(householdId: string, receiptId: string): Promise<void> {
    const { error } = await supabase.rpc('delete_receipt', { receipt_id_input: receiptId });
    if (error) throw error;
    await refreshAfterReceipt(householdId);
}
