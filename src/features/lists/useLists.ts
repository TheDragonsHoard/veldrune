import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '../../lib/auth';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { fetchListItems, fetchLists, type ListItem, type SharedList } from './listsApi';

/** The household's lists and all of their items. */
export function useLists(householdId: string) {
    const [lists, setLists] = useState<SharedList[]>([]);
    const [items, setItems] = useState<ListItem[]>([]);
    const [myPersonId, setMyPersonId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        try {
            const [listRows, me] = await Promise.all([fetchLists(householdId), fetchMyPersonId()]);
            const itemRows = await fetchListItems(listRows.map((l) => l.id));
            setLists(listRows);
            setItems(itemRows);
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

    return { lists, items, myPersonId, loading, error, refresh };
}
