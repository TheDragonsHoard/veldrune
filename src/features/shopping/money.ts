import type { ShoppingItem } from './shoppingApi';

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** 349 -> "$3.49" */
export function formatCents(cents: number): string {
    return dollars.format(cents / 100);
}

/** "3.49", "$3.49" or "3" -> cents. Empty -> null. Anything else -> NaN. */
export function parseDollars(text: string): number | null {
    const cleaned = text.trim().replace(/^\$/, '').replace(/,/g, '');
    if (cleaned === '') return null;
    if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(cleaned)) return Number.NaN;
    return Math.round(Number(cleaned) * 100);
}

/** Cents as text for an input: 349 -> "3.49", null -> "". */
export function centsToInput(cents: number | null): string {
    return cents === null ? '' : (cents / 100).toFixed(2);
}

function todayIso(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A coupon counts until the end of its last day. One without a date never expires. */
export function couponExpired(item: ShoppingItem): boolean {
    return item.coupon_expires_on !== null && item.coupon_expires_on < todayIso();
}

/** What a coupon takes off, or 0 if there isn't one or it has expired. */
export function couponSavings(item: ShoppingItem): number {
    return item.coupon_cents && !couponExpired(item) ? item.coupon_cents : 0;
}

export interface ListTotals {
    /** Sum of every priced item. */
    subtotal: number;
    /** Coupons still good. */
    savings: number;
    /** Items with no price yet, which the total leaves out. */
    unpriced: number;
    /** True when any price in the total is an estimate. */
    estimated: boolean;
    count: number;
}

/** Totals for items still to buy. */
export function totalsFor(items: ShoppingItem[]): ListTotals {
    const open = items.filter((i) => !i.checked_at);
    return {
        subtotal: open.reduce((sum, i) => sum + (i.price_cents ?? 0), 0),
        savings: open.reduce((sum, i) => sum + couponSavings(i), 0),
        unpriced: open.filter((i) => i.price_cents === null).length,
        estimated: open.some((i) => i.price_cents !== null && i.price_is_estimate),
        count: open.length,
    };
}

/** "About $42.10 · $3.00 off with coupons · 2 without a price" */
export function totalsText(totals: ListTotals): string | null {
    if (totals.count === 0) return null;
    if (totals.subtotal === 0 && totals.unpriced === totals.count) return null;

    const net = Math.max(0, totals.subtotal - totals.savings);
    const parts = [`${totals.estimated ? 'About ' : ''}${formatCents(net)}`];
    if (totals.savings > 0) parts.push(`${formatCents(totals.savings)} off with coupons`);
    if (totals.unpriced > 0) parts.push(`${totals.unpriced} without a price`);
    return parts.join(' · ');
}
