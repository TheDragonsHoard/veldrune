import { queryClient } from '../../lib/queryClient';
import { isNetworkError } from '../../lib/online';
import { setItemChecked, type ShoppingItem } from './shoppingApi';

/**
 * Checking items off the shopping list works with no signal. The tick shows at
 * once; if it can't be sent, it waits on the phone and goes when the signal is back
 * (useOfflineSync in the app header calls sendQueuedTicks). Each item keeps only its
 * latest state, and the time of the tap is sent, not the time it arrived.
 *
 * The queue belongs to whoever is signed in; AuthProvider forgets it when someone
 * else signs in.
 */

const STORAGE_KEY = 'veldrune-offline-shopping';

/** Fired on window when the number of waiting ticks changes. */
export const QUEUE_CHANGED_EVENT = 'veldrune:offline-shopping';

interface QueuedTick {
    householdId: string;
    itemId: string;
    checked: boolean;
    /** When the item was ticked, ISO. */
    at: string;
}

function readQueue(): QueuedTick[] {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as QueuedTick[];
    } catch {
        return [];
    }
}

function writeQueue(queue: QueuedTick[]): void {
    try {
        if (queue.length === 0) localStorage.removeItem(STORAGE_KEY);
        else localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
    } catch {
        // Storage unavailable: the tick still shows, but won't survive closing the app
    }
    window.dispatchEvent(new Event(QUEUE_CHANGED_EVENT));
}

export function queuedTickCount(): number {
    return readQueue().length;
}

export function forgetQueuedTicks(): void {
    writeQueue([]);
}

type ShoppingData = { items: ShoppingItem[] };

/** Shows the tick straight away, in every open copy of the list. */
function showTick(householdId: string, itemId: string, checked: boolean, at: string): void {
    queryClient.setQueryData<ShoppingData>(['shopping', householdId], (prev) =>
        prev
            ? {
                  ...prev,
                  items: prev.items.map((item) =>
                      item.id === itemId ? { ...item, checked_at: checked ? at : null } : item,
                  ),
              }
            : prev,
    );
}

function enqueue(tick: QueuedTick): void {
    // Only the latest state of each item matters
    writeQueue([...readQueue().filter((t) => t.itemId !== tick.itemId), tick]);
}

/**
 * Checks an item off (or back on). Returns 'queued' when there's no signal and it
 * will be sent later. Other failures (the item was deleted, say) are thrown as usual.
 */
export async function tickItem(householdId: string, itemId: string, checked: boolean): Promise<'sent' | 'queued'> {
    const at = new Date().toISOString();
    showTick(householdId, itemId, checked, at);

    if (!navigator.onLine) {
        enqueue({ householdId, itemId, checked, at });
        return 'queued';
    }
    try {
        await setItemChecked(itemId, checked, at);
        return 'sent';
    } catch (err) {
        if (!isNetworkError(err)) throw err;
        enqueue({ householdId, itemId, checked, at });
        return 'queued';
    }
}

let sending = false;

/**
 * Sends waiting ticks in the order they were made. Stops at the first lost
 * connection and keeps the rest; a tick the database refuses (the item was
 * removed meanwhile) is dropped. Returns how many were sent and dropped.
 */
export async function sendQueuedTicks(): Promise<{ sent: number; dropped: number }> {
    if (sending || !navigator.onLine) return { sent: 0, dropped: 0 };
    sending = true;
    let sent = 0;
    let dropped = 0;
    const households = new Set<string>();

    try {
        for (const tick of readQueue()) {
            try {
                await setItemChecked(tick.itemId, tick.checked, tick.at);
                sent += 1;
            } catch (err) {
                if (isNetworkError(err)) break;
                dropped += 1;
            }
            households.add(tick.householdId);
            // Remove just this one, keeping any tick made while sending
            writeQueue(readQueue().filter((t) => !(t.itemId === tick.itemId && t.at === tick.at)));
        }
    } finally {
        sending = false;
    }

    for (const householdId of households) {
        void queryClient.invalidateQueries({ queryKey: ['shopping', householdId] });
        void queryClient.invalidateQueries({ queryKey: ['spending', householdId] });
    }
    return { sent, dropped };
}
