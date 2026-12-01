import { useEffect, useState } from 'react';
import { fetchUnreadCounts, subscribeToAllMessages, UNREAD_CHANGED_EVENT } from './messagesApi';

/**
 * Total unread messages across every conversation, kept current as messages arrive
 * and as conversations are read.
 */
export function useUnreadTotal(): number {
    const [total, setTotal] = useState(0);

    useEffect(() => {
        let latest = 0;

        // Only the newest count is kept if reloads overlap
        function reload() {
            const id = ++latest;
            fetchUnreadCounts()
                .then((counts) => {
                    if (id !== latest) return;
                    let sum = 0;
                    for (const n of counts.values()) sum += n;
                    setTotal(sum);
                })
                .catch(() => {
                    // The header stays quiet if counts can't load
                });
        }

        reload();
        window.addEventListener(UNREAD_CHANGED_EVENT, reload);
        const unsubscribe = subscribeToAllMessages(reload);

        return () => {
            latest = -1;
            window.removeEventListener(UNREAD_CHANGED_EVENT, reload);
            unsubscribe();
        };
    }, []);

    return total;
}
