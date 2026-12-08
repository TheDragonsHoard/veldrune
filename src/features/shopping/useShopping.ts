import { useCallback, useEffect } from 'react';
import { queryClient } from '../../lib/queryClient';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { fetchShoppingItems, subscribeToShoppingChanges, type ShoppingItem } from './shoppingApi';
import { useHouseholdStores } from './stores/useHouseholdStores';

const NO_ITEMS: ShoppingItem[] = [];

/**
 * One action can change several rows at once ("Clear checked", adding a recipe's
 * ingredients, putting a trip away), so changes arriving within this window reload once.
 */
const LIVE_RELOAD_DELAY_MS = 300;

export function useShopping(householdId: string) {
    const load = useCallback(async () => {
        const [items, myPersonId] = await Promise.all([fetchShoppingItems(householdId), fetchMyPersonId()]);
        return { items, myPersonId };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(['shopping', householdId], load);
    // The stores are their own shared, live copy (Shopping > Our stores)
    const { stores, following, branchesByStore, currentBranch } = useHouseholdStores(householdId);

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
        /** Every store the household has had, so old items still name theirs. */
        stores,
        /** The stores it shops now: what store choices offer. */
        following,
        /** The branches chosen for each store. */
        branchesByStore,
        /** Where the household is shopping now (one branch), if one is set. */
        currentBranch,
        myPersonId: data?.myPersonId ?? null,
        loading,
        error,
        refresh,
    };
}
