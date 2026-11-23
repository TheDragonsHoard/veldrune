import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/cn';
import {
    fetchNotifications,
    markNotificationsRead,
    type AppNotification,
} from './notificationsApi';

export function NotificationBell() {
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState<AppNotification[]>([]);
    const ref = useRef<HTMLDivElement>(null);

    const unread = items.filter((i) => !i.read_at).length;

    const load = useCallback(async () => {
        try {
            setItems(await fetchNotifications());
        } catch {
            // The header stays quiet if notifications can't load
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    // Close the panel when clicking anywhere else
    useEffect(() => {
        if (!open) return;

        function handlePointer(event: MouseEvent) {
            if (ref.current && !ref.current.contains(event.target as Node)) {
                setOpen(false);
            }
        }

        document.addEventListener('mousedown', handlePointer);
        return () => document.removeEventListener('mousedown', handlePointer);
    }, [open]);

    async function toggle() {
        const next = !open;
        setOpen(next);

        if (next && unread > 0) {
            try {
                await markNotificationsRead();
                const now = new Date().toISOString();
                setItems((prev) => prev.map((i) => ({ ...i, read_at: i.read_at ?? now })));
            } catch {
                // Leave them unread if the update fails
            }
        }
    }

    return (
        <div className="bell" ref={ref}>
            <button
                type="button"
                className="bell__button"
                aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
                aria-expanded={open}
                onClick={toggle}
            >
                <span aria-hidden="true">🔔</span>
                {unread > 0 && <span className="bell__badge">{unread}</span>}
            </button>

            {open && (
                <div className="bell__panel" role="dialog" aria-label="Notifications">
                    {items.length === 0 ? (
                        <p className="muted">No notifications yet.</p>
                    ) : (
                        items.map((item) => (
                            <div
                                key={item.id}
                                className={cn('bell__item', !item.read_at && 'bell__item--unread')}
                            >
                                <strong>{item.title}</strong>
                                {item.body && <div className="bell__body">{item.body}</div>}
                                <div className="muted">
                                    {new Date(item.created_at).toLocaleString(undefined, {
                                        month: 'short',
                                        day: 'numeric',
                                        hour: 'numeric',
                                        minute: '2-digit',
                                    })}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            )}
        </div>
    );
}
