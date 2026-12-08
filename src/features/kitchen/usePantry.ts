import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { useHouseholdStores } from '../shopping/stores/useHouseholdStores';
import { fetchPantry, type PantryItem } from './kitchenApi';

const NO_ITEMS: PantryItem[] = [];

/** The household's pantry. Shared by the Pantry page and the Kitchen tile. */
export function usePantry(householdId: string) {
    const load = useCallback(async () => {
        const [items, myPersonId] = await Promise.all([fetchPantry(householdId), fetchMyPersonId()]);
        return { items, myPersonId };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(['pantry', householdId], load);
    const { stores, following } = useHouseholdStores(householdId);

    return {
        items: data?.items ?? NO_ITEMS,
        myPersonId: data?.myPersonId ?? null,
        /** For "where it came from": every store the household has had. */
        stores,
        /** The stores it shops now, for the scan form's store choice. */
        following,
        loading,
        error,
        refresh,
    };
}
