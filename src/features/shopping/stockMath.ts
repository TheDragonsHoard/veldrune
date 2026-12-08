/*
  What a store's stock level says on the list (kroger_stock_phase75, Dec 7,
  2026). No database import, so the tests load it (stockMath.test.ts).

  Kroger sends HIGH, LOW or TEMPORARILY_OUT_OF_STOCK; Veldrune keeps those as
  'high', 'low' and 'out' and writes them the way a shopper would say them. The
  check is made with the daily deals look, so it can be a day old, and the age
  is part of the line rather than hidden.
*/
import { localDay } from '../../lib/dates';

export type StockLevel = 'high' | 'low' | 'out';

export interface StockRow {
    /** Kroger's own store id, the number the check was made at. */
    location_id: string;
    item_key: string;
    stock_level: StockLevel;
    product_name: string | null;
    checked_at: string;
}

/** "In stock", "Low stock", "Out of stock". */
export function stockLabel(level: StockLevel): string {
    if (level === 'high') return 'In stock';
    if (level === 'low') return 'Low stock';
    return 'Out of stock';
}

/** The look the line takes: quiet, a warning, or an alert. */
export function stockTone(level: StockLevel): 'ok' | 'warn' | 'alert' {
    if (level === 'high') return 'ok';
    if (level === 'low') return 'warn';
    return 'alert';
}

/** "checked today", "checked yesterday", "checked 3 days ago". */
export function stockAge(checkedAt: string, now: Date = new Date()): string {
    const then = new Date(checkedAt);
    if (Number.isNaN(then.getTime())) return 'checked recently';
    const days = Math.round(
        (Date.parse(`${localDay(now)}T00:00:00Z`) - Date.parse(`${localDay(then)}T00:00:00Z`)) / 86_400_000,
    );
    if (days <= 0) return 'checked today';
    if (days === 1) return 'checked yesterday';
    return `checked ${days} days ago`;
}
