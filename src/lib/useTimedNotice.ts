import { useCallback, useEffect, useRef, useState } from 'react';

export interface Notice {
    tone: 'success' | 'info' | 'error';
    text: string;
}

const DEFAULT_DURATION = 4000;

/**
 * Holds one message that clears itself after a delay.
 * Errors never auto-clear, so they stay until the user dismisses them.
 */
export function useTimedNotice(defaultDuration = DEFAULT_DURATION) {
    const [notice, setNotice] = useState<Notice | null>(null);
    const timer = useRef<number | undefined>(undefined);

    const clear = useCallback(() => {
        window.clearTimeout(timer.current);
        setNotice(null);
    }, []);

    const show = useCallback(
        (next: Notice, duration = defaultDuration) => {
            window.clearTimeout(timer.current);
            setNotice(next);
            if (next.tone !== 'error') {
                timer.current = window.setTimeout(() => setNotice(null), duration);
            }
        },
        [defaultDuration],
    );

    useEffect(() => () => window.clearTimeout(timer.current), []);

    return { notice, show, clear };
}
