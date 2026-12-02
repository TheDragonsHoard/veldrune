/**
 * Trends: what the household buys, where, and how it changes over time.
 * Worked out in the browser from data the person can already see, so a private
 * budget stays private. No network or database here (trendsMath.test.ts).
 */

/** A remembered price: a checked-off list item or a receipt line. */
export interface TrendPurchase {
    item_key: string;
    item_name: string;
    store_id: string | null;
    quantity: string | null;
    price_cents: number;
    coupon_cents: number | null;
    recorded_at: string;
    receipt_id: string | null;
}

/** A budget bill for one period (not groceries, which come from purchases). */
export interface TrendBill {
    category: string;
    amount_cents: number;
    /** YYYY-MM-DD */
    due_on: string;
}

export interface TrendCook {
    recipe_title: string;
    cooked_at: string;
}

export interface TrendUse {
    item_name: string;
    /** When the recipe that used it was made. */
    cooked_at: string;
}

/** Tax lines from receipts (receipts_phase31.sql) count in totals, never as an item. */
export const TAX_KEY = '__tax';

export function netOf(p: Pick<TrendPurchase, 'price_cents' | 'coupon_cents'>): number {
    return Math.max(0, p.price_cents - (p.coupon_cents ?? 0));
}

function monthKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function localDay(iso: string): string {
    const d = new Date(iso);
    return `${monthKey(d)}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------- Spending by month ----------

export interface MonthSpending {
    key: string;
    start: Date;
    shopping: number;
    bills: number;
}

/** The last `months` months, oldest first: shopping (purchases) and bills, by local month. */
export function monthlySpending(purchases: TrendPurchase[], bills: TrendBill[], months: number, now = new Date()): MonthSpending[] {
    const result: MonthSpending[] = [];
    for (let i = months - 1; i >= 0; i -= 1) {
        const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
        result.push({ key: monthKey(start), start, shopping: 0, bills: 0 });
    }
    const byKey = new Map(result.map((m) => [m.key, m]));
    for (const p of purchases) {
        const m = byKey.get(monthKey(new Date(p.recorded_at)));
        if (m) m.shopping += netOf(p);
    }
    for (const b of bills) {
        const m = byKey.get(b.due_on.slice(0, 7));
        if (m) m.bills += b.amount_cents;
    }
    return result;
}

/** Bills added up by category, largest first. */
export function billsByCategory(bills: TrendBill[]): { category: string; total: number }[] {
    const totals = new Map<string, number>();
    for (const b of bills) totals.set(b.category, (totals.get(b.category) ?? 0) + b.amount_cents);
    return [...totals].map(([category, total]) => ({ category, total })).sort((a, b) => b.total - a.total);
}

// ---------- Stores ----------

export interface StoreStats {
    store_id: string | null;
    spent: number;
    /** Separate days shopped there. */
    trips: number;
    averageTrip: number;
    /** YYYY-MM-DD */
    lastVisit: string;
}

/** Each store's spending, trips (days shopped) and average trip, biggest spend first. */
export function storeStats(purchases: TrendPurchase[]): StoreStats[] {
    const stores = new Map<string | null, { spent: number; days: Set<string>; last: string }>();
    for (const p of purchases) {
        const s = stores.get(p.store_id) ?? { spent: 0, days: new Set<string>(), last: '' };
        const day = localDay(p.recorded_at);
        s.spent += netOf(p);
        s.days.add(day);
        if (day > s.last) s.last = day;
        stores.set(p.store_id, s);
    }
    return [...stores]
        .map(([store_id, s]) => ({
            store_id,
            spent: s.spent,
            trips: s.days.size,
            averageTrip: Math.round(s.spent / s.days.size),
            lastVisit: s.last,
        }))
        .sort((a, b) => b.spent - a.spent);
}

// ---------- Items ----------

export interface ItemStats {
    key: string;
    /** The name it was last bought under. */
    name: string;
    /** Times bought. */
    count: number;
    spent: number;
    /** Where it's bought most often ("where each item comes from"). */
    usualStore: string | null;
    /** Price change between the first and latest purchase of the same size, or null. */
    change: { from: number; to: number; percent: number } | null;
}

/** Shortest gap between first and latest purchase for a price change to mean anything. */
const CHANGE_MIN_DAYS = 14;

export function itemStats(purchases: TrendPurchase[]): ItemStats[] {
    const groups = new Map<string, TrendPurchase[]>();
    for (const p of purchases) {
        if (p.item_key === TAX_KEY) continue;
        const list = groups.get(p.item_key) ?? [];
        list.push(p);
        groups.set(p.item_key, list);
    }

    return [...groups].map(([key, list]) => {
        const sorted = [...list].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
        const latest = sorted[sorted.length - 1];

        const storeCounts = new Map<string | null, number>();
        for (const p of sorted) storeCounts.set(p.store_id, (storeCounts.get(p.store_id) ?? 0) + 1);
        const usualStore = [...storeCounts].sort((a, b) => b[1] - a[1])[0][0];

        // Compare like with like: the latest purchase against the first of the same size
        const sameSize = sorted.filter((p) => (p.quantity ?? '') === (latest.quantity ?? ''));
        const first = sameSize[0];
        const days = (new Date(latest.recorded_at).getTime() - new Date(first.recorded_at).getTime()) / 86_400_000;
        const change =
            sameSize.length >= 2 && days >= CHANGE_MIN_DAYS && first.price_cents > 0
                ? {
                      from: first.price_cents,
                      to: latest.price_cents,
                      percent: Math.round(((latest.price_cents - first.price_cents) / first.price_cents) * 1000) / 10,
                  }
                : null;

        return {
            key,
            name: latest.item_name,
            count: sorted.length,
            spent: sorted.reduce((sum, p) => sum + netOf(p), 0),
            usualStore,
            change,
        };
    });
}

/** Items whose price moved, biggest move first, ignoring changes under 1%. */
export function priceChanges(items: ItemStats[]): ItemStats[] {
    return items
        .filter((i) => i.change && Math.abs(i.change.percent) >= 1)
        .sort((a, b) => Math.abs(b.change!.percent) - Math.abs(a.change!.percent));
}

// ---------- Kitchen ----------

/** How often each name appears, most first; ties keep the most recent first. */
export function countBy<T>(rows: T[], name: (row: T) => string, at: (row: T) => string): { name: string; count: number; last: string }[] {
    const counts = new Map<string, { name: string; count: number; last: string }>();
    for (const row of rows) {
        const key = name(row).trim().toLowerCase();
        const c = counts.get(key) ?? { name: name(row).trim(), count: 0, last: '' };
        c.count += 1;
        if (at(row) > c.last) c.last = at(row);
        counts.set(key, c);
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}
