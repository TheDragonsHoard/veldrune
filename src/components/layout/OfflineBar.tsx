import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useOnline } from '../../lib/online';
import { useTimedNotice } from '../../lib/useTimedNotice';
import { QUEUE_CHANGED_EVENT, queuedTickCount, sendQueuedTicks } from '../../features/shopping/offlineShopping';
import { NoticeBar } from '../ui';

function useQueuedTicks(): number {
    return useSyncExternalStore(
        (onChange) => {
            window.addEventListener(QUEUE_CHANGED_EVENT, onChange);
            window.addEventListener('storage', onChange);
            return () => {
                window.removeEventListener(QUEUE_CHANGED_EVENT, onChange);
                window.removeEventListener('storage', onChange);
            };
        },
        queuedTickCount,
        () => 0,
    );
}

/**
 * Under the header: says when there's no signal, and sends shopping ticks made
 * offline as soon as the signal is back (and when the app opens with some waiting).
 */
export function OfflineBar() {
    const online = useOnline();
    const waiting = useQueuedTicks();
    const { notice, show, clear } = useTimedNotice(5000);

    // The count drops while sending, which re-runs the effect, so only unmounting stops the message
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    useEffect(() => {
        if (!online || waiting === 0) return;
        void sendQueuedTicks().then(({ sent, dropped }) => {
            if (!mounted.current || (sent === 0 && dropped === 0)) return;
            const parts = [];
            if (sent) parts.push(`Sent ${sent} shopping ${sent === 1 ? 'tick' : 'ticks'} made offline`);
            if (dropped) parts.push(`${dropped} couldn't be sent because the item was removed`);
            show({ tone: dropped ? 'info' : 'success', text: `${parts.join('; ')}.` });
        });
    }, [online, waiting, show]);

    // Mounted only while offline, so Hide lasts until the signal comes back
    if (!online) return <OfflineMessage waiting={waiting} />;
    return <NoticeBar notice={notice} onDismiss={clear} />;
}

function OfflineMessage({ waiting }: { waiting: number }) {
    const [hidden, setHidden] = useState(false);
    if (hidden) return null;

    return (
        <div className="offline-bar" role="status">
            <p>
                <strong>You're offline.</strong> Showing what was last loaded. You can still tick items off the
                shopping list; other changes need a connection.
                {waiting > 0 && ` ${waiting} ${waiting === 1 ? 'tick is' : 'ticks are'} waiting to send.`}
            </p>
            <button type="button" className="text-button" onClick={() => setHidden(true)}>
                Hide
            </button>
        </div>
    );
}
