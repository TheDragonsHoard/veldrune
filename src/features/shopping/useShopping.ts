import { useCallback, useEffect } from 'react';
import { queryClient } from '../../lib/queryClient';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import {
    fetchShoppingItems,
    fetchStores,
    subscribeToShoppingChanges,
    type ShoppingItem,
    type Store,
} from './shoppingApi';

const NO_ITEMS: ShoppingItem[] = [];
const NO_STORES: Store[] = [];

/**
 * One action can change several rows at once ("Clear checked", adding a recipe's
 * ingredients, putting a trip away), so changes arriving within this window reload once.
 */
const LIVE_RELOAD_DELAY_MS = 300;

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

    // Live: when anyone in the household changes the list, every open copy reloads.
    // Checking items off changes spending too, so that reloads the next time it's shown.
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const unsubscribe = subscribeToShoppingChanges(householdId, () => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                void refresh();
                void queryClient.invalidateQueries({ queryKey: ['spending', householdId] });
            }, LIVE_RELOAD_DELAY_MS);
        });
        return () => {
            clearTimeout(timer);
            unsubscribe();
        };
    }, [householdId, refresh]);

    return {
        items: data?.items ?? NO_ITEMS,
        stores: data?.stores ?? NO_STORES,
        myPersonId: data?.myPersonId ?? null,
        loading,
        error,
        refresh,
    };
}
