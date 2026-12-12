import { useState } from 'react';
import { getErrorMessage } from '../../../lib/auth';
import { formatCents } from '../../../lib/money';
import { addShoppingItem, type Store } from '../shoppingApi';
import type { FlyerItem } from './flippApi';

/**
 * Filing one flyer price on the shopping list, for both ways a flyer's items
 * are shown (ruled rows on the Deals tab, cards on the Weekly ad tab), so the
 * two can't drift on what the button says or where the item lands.
 */
export function useAddFlyerItem(householdId: string, item: FlyerItem, merchant: string, store: Store | null) {
    const [busy, setBusy] = useState(false);
    const [added, setAdded] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function add() {
        setBusy(true);
        setError(null);
        try {
            await addShoppingItem({
                householdId,
                name: item.name,
                quantity: null,
                notes: `On sale: ${formatCents(item.priceCents)}${merchant ? ` at ${merchant}` : ''} (flyer)`,
                storeId: store?.id ?? null,
            });
            setAdded(true);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return { busy, added, error, add };
}
