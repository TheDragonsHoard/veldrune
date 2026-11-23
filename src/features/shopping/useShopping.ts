import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '../../lib/auth';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { fetchShoppingItems, fetchStores, type ShoppingItem, type Store } from './shoppingApi';

export function useShopping(householdId: string) {
    const [items, setItems] = useState<ShoppingItem[]>([]);
    const [stores, setStores] = useState<Store[]>([]);
    const [myPersonId, setMyPersonId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        try {
            const [list, storeList, me] = await Promise.all([
                fetchShoppingItems(householdId),
                fetchStores(householdId),
                fetchMyPersonId(),
            ]);
            setItems(list);
            setStores(storeList);
            setMyPersonId(me);
            setError(null);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [householdId]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    return { items, stores, myPersonId, loading, error, refresh };
}
