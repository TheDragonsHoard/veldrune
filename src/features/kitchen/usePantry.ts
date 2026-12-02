import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { fetchStores, type Store } from '../shopping/shoppingApi';
import { fetchPantry, type PantryItem } from './kitchenApi';

const NO_ITEMS: PantryItem[] = [];
const NO_STORES: Store[] = [];

/** The household's pantry. Shared by the Pantry page and the Kitchen tile. */
export function usePantry(householdId: string) {
    const load = useCallback(async () => {
        const [items, myPersonId, stores] = await Promise.all([
            fetchPantry(householdId),
            fetchMyPersonId(),
            fetchStores(householdId),
        ]);
        return { items, myPersonId, stores };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(['pantry', householdId], load);

    return {
        items: data?.items ?? NO_ITEMS,
        myPersonId: data?.myPersonId ?? null,
        /** For "where it came from" and the scan form's store choice. */
        stores: data?.stores ?? NO_STORES,
        loading,
        error,
        refresh,
    };
}
