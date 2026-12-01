import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellIcon } from '../../components/icons';
import { cn } from '../../lib/cn';
import { useAsyncData } from '../../lib/useAsyncData';
import {
    fetchNotifications,
    markNotificationsRead,
    notificationLink,
    subscribeToNotifications,
    type AppNotification,
} from './notificationsApi';

const NO_ITEMS: AppNotification[] = [];

/** A burst of changes (several people read or write at once) reloads once. */
const LIVE_RELOAD_DELAY_MS = 300;

function formatWhen(iso: string): string {
    return new Date(iso).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}

export function NotificationBell() {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    // The header stays quiet if notifications can't load, so the error isn't shown
    const { data, setData, refresh } = useAsyncData(fetchNotifications);
    const items = data ?? NO_ITEMS;

    const unread = items.filter((i) => !i.read_at).length;

    // Reload when a notification arrives or changes, such as a new message or a conversation being read
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const unsubscribe = subscribeToNotifications(() => {
            clearTimeout(timer);
            timer = setTimeout(() => void refresh(), LIVE_RELOAD_DELAY_MS);
        });
        return () => {
            clearTimeout(timer);
            unsubscribe();
        };
    }, [refresh]);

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
                <BellIcon />
                {unread > 0 && <span className="bell__badge">{unread}</span>}
            </button>

            {open && (
                <div className="bell__panel" role="dialog" aria-label="Notifications">
                    {items.length === 0 ? (
                        <p className="muted">No notifications yet.</p>
                    ) : (
                        items.map((item) => {
                            const link = notificationLink(item);
                            const className = cn(
                                'bell__item',
                                !item.read_at && 'bell__item--unread',
                                link && 'bell__item--link',
                            );
                            const content = (
                                <>
                                    <strong>{item.title}</strong>
                                    {item.body && <div className="bell__body">{item.body}</div>}
                                    <div className="muted">{formatWhen(item.created_at)}</div>
                                </>
                            );

                            // Message and recipe comment notifications open what they're about
                            return link ? (
                                <Link
                                    key={item.id}
                                    to={link}
                                    className={className}
                                    onClick={() => setOpen(false)}
                                >
                                    {content}
                                </Link>
                            ) : (
                                <div key={item.id} className={className}>
                                    {content}
                                </div>
                            );
                        })
                    )}
                </div>
            )}
        </div>
    );
}
