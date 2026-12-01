import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { fetchShoppingItems, fetchStores, type ShoppingItem, type Store } from './shoppingApi';

const NO_ITEMS: ShoppingItem[] = [];
const NO_STORES: Store[] = [];

export function useShopping(householdId: string) {
    const load = useCallback(async () => {
        const [items, stores, myPersonId] = await Promise.all([
            fetchShoppingItems(householdId),
            fetchStores(householdId),
            fetchMyPersonId(),
        ]);
        return { items, stores, myPersonId };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(['shopping', householdId], load);

    return {
        items: data?.items ?? NO_ITEMS,
        stores: data?.stores ?? NO_STORES,
        myPersonId: data?.myPersonId ?? null,
        loading,
        error,
        refresh,
    };
}
