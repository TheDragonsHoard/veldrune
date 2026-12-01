import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { fetchListItems, fetchLists, type ListItem, type SharedList } from './listsApi';

const NO_LISTS: SharedList[] = [];
const NO_ITEMS: ListItem[] = [];

/** The household's lists, your private lists, and all of their items. */
export function useLists(householdId: string) {
    const load = useCallback(async () => {
        const [lists, myPersonId] = await Promise.all([fetchLists(householdId), fetchMyPersonId()]);
        const items = await fetchListItems(lists.map((l) => l.id));
        return { lists, items, myPersonId };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(['lists', householdId], load);

    return {
        lists: data?.lists ?? NO_LISTS,
        items: data?.items ?? NO_ITEMS,
        myPersonId: data?.myPersonId ?? null,
        loading,
        error,
        refresh,
    };
}
