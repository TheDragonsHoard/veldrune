import * as Popover from '@radix-ui/react-popover';
import { useEffect, useState } from 'react';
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
import { PushSetting } from './PushSetting';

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

    // The header stays quiet if notifications can't load, so the error isn't shown
    const { data, setData, refresh } = useAsyncData(['notifications'], fetchNotifications);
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

    // Opening the panel marks everything read
    async function handleOpenChange(next: boolean) {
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

    // Radix Popover handles focus, Escape, tapping outside, and announcing the panel
    return (
        <Popover.Root open={open} onOpenChange={(next) => void handleOpenChange(next)}>
            <div className="bell">
                <Popover.Trigger
                    className="bell__button"
                    aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
                >
                    <BellIcon />
                    {unread > 0 && <span className="bell__badge">{unread}</span>}
                </Popover.Trigger>
            </div>

            <Popover.Portal>
                <Popover.Content
                    className="bell__panel popover"
                    aria-label="Notifications"
                    align="end"
                    sideOffset={8}
                    collisionPadding={12}
                >
                    <PushSetting />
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
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    );
}
