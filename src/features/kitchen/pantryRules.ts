import type { PantryItem } from './kitchenApi';

const DAY_MS = 24 * 60 * 60 * 1000;

/** An item is low when its quantity reaches the level set for it. */
export function isLowStock(item: PantryItem): boolean {
    return item.low_at !== null && item.quantity <= item.low_at;
}

/** Expired, expiring within three days, or nothing to flag. */
export function expiryStatus(item: PantryItem): 'expired' | 'soon' | null {
    if (!item.expires_on) return null;

    const endOfDay = new Date(`${item.expires_on}T23:59:59`).getTime();
    const remaining = endOfDay - Date.now();

    if (remaining < 0) return 'expired';
    if (remaining < 3 * DAY_MS) return 'soon';
    return null;
}
