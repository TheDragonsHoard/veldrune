import { useCallback, useEffect, useState } from 'react';
import { fetchUnreadCounts, subscribeToAllMessages, UNREAD_CHANGED_EVENT } from './messagesApi';

/**
 * Total unread messages across every conversation, kept current as messages arrive
 * and as conversations are read.
 */
export function useUnreadTotal(): number {
    const [total, setTotal] = useState(0);

    const load = useCallback(async () => {
        try {
            const counts = await fetchUnreadCounts();
            let sum = 0;
            for (const n of counts.values()) sum += n;
            setTotal(sum);
        } catch {
            // The header stays quiet if counts can't load
        }
    }, []);

    useEffect(() => {
        void load();

        const reload = () => void load();
        window.addEventListener(UNREAD_CHANGED_EVENT, reload);
        const unsubscribe = subscribeToAllMessages(reload);

        return () => {
            window.removeEventListener(UNREAD_CHANGED_EVENT, reload);
            unsubscribe();
        };
    }, [load]);

    return total;
}
