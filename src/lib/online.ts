import { useSyncExternalStore } from 'react';

/** True while the browser believes it has a connection. */
export function useOnline(): boolean {
    return useSyncExternalStore(
        (onChange) => {
            window.addEventListener('online', onChange);
            window.addEventListener('offline', onChange);
            return () => {
                window.removeEventListener('online', onChange);
                window.removeEventListener('offline', onChange);
            };
        },
        () => navigator.onLine,
        () => true,
    );
}

/**
 * True when a failed request failed for lack of a connection rather than being
 * refused. Browsers word it differently: Chrome "Failed to fetch", Firefox
 * "NetworkError", Safari "Load failed".
 */
export function isNetworkError(err: unknown): boolean {
    if (!navigator.onLine) return true;
    const message =
        err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : '';
    return /Failed to fetch|NetworkError|Load failed|network request failed/i.test(message);
}
