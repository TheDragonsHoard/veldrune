/*
  The rows find-deals writes, kept apart from the fetching so Vitest can check
  what a long product name, a missing brand or a missing store does without
  calling Kroger or Open Prices. The database truncates these again.
*/
import type { AdItem } from './weeklyAd.ts';
import type { FoundDeal, StockLevel } from './dealsMatch.ts';

export interface DealRow {
    household_id: string;
    item_key: string;
    item_name: string;
    reason: 'list' | 'pinned' | 'usual';
    source: string;
    product_name: string;
    brand: string | null;
    size: string | null;
    store_label: string | null;
    sale_cents: number;
    regular_cents: number | null;
    seen_on: string | null;
    link: string | null;
    /** The chosen branch the price is from (store_branches), or null for a chain-wide price. */
    branch_id: string | null;
}

export interface WatchedDealItem {
    item_key: string;
    item_name: string;
    reason: 'list' | 'pinned' | 'usual';
}

export function dealRow(
    householdId: string,
    item: WatchedDealItem,
    source: string,
    deal: FoundDeal,
    branchId: string | null = null,
): DealRow {
    return {
        household_id: householdId,
        item_key: item.item_key,
        item_name: item.item_name,
        reason: item.reason,
        source,
        product_name: deal.productName.slice(0, 200),
        brand: deal.brand?.slice(0, 80) ?? null,
        size: deal.size?.slice(0, 40) ?? null,
        store_label: deal.storeLabel?.slice(0, 120) ?? null,
        sale_cents: deal.saleCents,
        regular_cents: deal.regularCents,
        seen_on: deal.seenOn,
        link: deal.link,
        branch_id: branchId,
    };
}

/** One item's stock at one Kroger store (store_stock, kroger_stock_phase75). */
export interface StockRow {
    /** Kroger's own locationId, the store the check was made at. */
    location_id: string;
    item_key: string;
    item_name: string;
    product_name: string | null;
    stock_level: StockLevel;
    checked_at: string;
}

export function stockRow(
    item: WatchedDealItem,
    locationId: string,
    productName: string | null,
    level: StockLevel,
    checkedAt: string,
): StockRow {
    return {
        location_id: locationId.slice(0, 40),
        item_key: item.item_key,
        item_name: item.item_name,
        product_name: productName?.slice(0, 200) ?? null,
        stock_level: level,
        checked_at: checkedAt,
    };
}

export interface AdRow {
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

export function adRow(item: AdItem): AdRow {
    return {
        product_id: item.productId,
        department: item.department,
        name: item.name,
        brand: item.brand,
        size: item.size,
        sale_cents: item.saleCents,
        regular_cents: item.regularCents,
        image_url: item.imageUrl,
        link: item.link,
    };
}
