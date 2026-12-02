import { supabase } from '../../lib/supabase';

/**
 * Spending, added up from the prices remembered when items with an entered price
 * are checked off (shopping_prices; see shopping_spending_phase26.sql).
 */

export interface Purchase {
    id: string;
    shopping_item_id: string | null;
    item_name: string;
    quantity: string | null;
    store_id: string | null;
    price_cents: number;
    coupon_cents: number | null;
    recorded_at: string;
}

/** What was paid after coupons. */
export function netOf(p: Purchase): number {
    return Math.max(0, p.price_cents - (p.coupon_cents ?? 0));
}

/** The last twelve months of purchases, newest first, each counted once. */
export async function fetchPurchases(householdId: string): Promise<Purchase[]> {
    const since = new Date();
    since.setMonth(since.getMonth() - 12, 1);
    since.setHours(0, 0, 0, 0);

    const { data, error } = await supabase
        .from('shopping_prices')
        .select('id, shopping_item_id, item_name, quantity, store_id, price_cents, coupon_cents, recorded_at')
        .eq('household_id', householdId)
        .gte('recorded_at', since.toISOString())
        .order('recorded_at', { ascending: false });
    if (error) throw error;

    // A price changed after checking off is recorded again; only the latest counts
    const seen = new Set<string>();
    return ((data ?? []) as Purchase[]).filter((p) => {
        if (!p.shopping_item_id) return true;
        if (seen.has(p.shopping_item_id)) return false;
        seen.add(p.shopping_item_id);
        return true;
    });
}

// ---------- Grouping, in the viewer's own time zone ----------

/** "2026-11" for a moment, by local time. */
export function monthKey(iso: string | Date): string {
    const d = typeof iso === 'string' ? new Date(iso) : iso;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function dayKey(iso: string): string {
    const d = new Date(iso);
    return `${monthKey(d)}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface MonthTotal {
    key: string;
    /** The first of the month, for labels. */
    start: Date;
    spent: number;
    saved: number;
    count: number;
}

/** Totals for the last `months` months, oldest first, including empty ones. */
export function monthTotals(purchases: Purchase[], months: number): MonthTotal[] {
    const now = new Date();
    const result: MonthTotal[] = [];
    for (let i = months - 1; i >= 0; i -= 1) {
        const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
        result.push({ key: monthKey(start), start, spent: 0, saved: 0, count: 0 });
    }
    const byKey = new Map(result.map((m) => [m.key, m]));
    for (const p of purchases) {
        const m = byKey.get(monthKey(p.recorded_at));
        if (!m) continue;
        m.spent += netOf(p);
        m.saved += p.coupon_cents ?? 0;
        m.count += 1;
    }
    return result;
}

export interface Trip {
    key: string;
    day: Date;
    store_id: string | null;
    purchases: Purchase[];
    spent: number;
    saved: number;
}

/** A trip is everything checked off at one store on one day. Newest first. */
export function tripsOf(purchases: Purchase[]): Trip[] {
    const trips = new Map<string, Trip>();
    for (const p of purchases) {
        const key = `${dayKey(p.recorded_at)}|${p.store_id ?? ''}`;
        let trip = trips.get(key);
        if (!trip) {
            const d = new Date(p.recorded_at);
            trip = {
                key,
                day: new Date(d.getFullYear(), d.getMonth(), d.getDate()),
                store_id: p.store_id,
                purchases: [],
                spent: 0,
                saved: 0,
            };
            trips.set(key, trip);
        }
        trip.purchases.push(p);
        trip.spent += netOf(p);
        trip.saved += p.coupon_cents ?? 0;
    }
    return [...trips.values()].sort((a, b) => b.day.getTime() - a.day.getTime());
}

/** Spending per store for one month, largest first. */
export function storeTotals(purchases: Purchase[], month: string): { store_id: string | null; spent: number }[] {
    const totals = new Map<string | null, number>();
    for (const p of purchases) {
        if (monthKey(p.recorded_at) !== month) continue;
        totals.set(p.store_id, (totals.get(p.store_id) ?? 0) + netOf(p));
    }
    return [...totals.entries()]
        .map(([store_id, spent]) => ({ store_id, spent }))
        .sort((a, b) => b.spent - a.spent);
}
