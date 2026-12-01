import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/cn';
import { useAsyncData } from '../../lib/useAsyncData';
import {
    fetchNotifications,
    markNotificationsRead,
    type AppNotification,
} from './notificationsApi';

const NO_ITEMS: AppNotification[] = [];

export function NotificationBell() {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    // The header stays quiet if notifications can't load, so the error isn't shown
    const { data, setData } = useAsyncData(fetchNotifications);
    const items = data ?? NO_ITEMS;

    const unread = items.filter((i) => !i.read_at).length;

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
                setData((prev) => prev && prev.map((i) => ({ ...i, read_at: i.read_at ?? now })));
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
