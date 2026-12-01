import { useCallback, useEffect, useRef, useState } from 'react';
import { getErrorMessage } from './auth';

export interface AsyncData<T> {
    /** The last loaded value, or null until the first load finishes. */
    data: T | null;
    loading: boolean;
    error: string | null;
    /** Loads again. Resolves once the new data (or error) is in state. */
    refresh: () => Promise<void>;
    /** Changes the loaded data locally, for example after marking something read. */
    setData: (update: (prev: T | null) => T | null) => void;
}

/**
 * Loads data when `load` changes, and again on refresh().
 *
 * - `load` must be memoized (useCallback) with the inputs it depends on, such as the
 *   household id. A new `load` means a new load.
 * - If loads overlap, only the newest result is kept, so a slow response for a
 *   household you've switched away from can't overwrite the current one.
 * - State is only set when a load settles, never synchronously inside the effect.
 * - `toMessage` turns an error into text; pass a module-level function so it's stable.
 */
export function useAsyncData<T>(
    load: () => Promise<T>,
    toMessage: (err: unknown) => string = getErrorMessage,
): AsyncData<T> {
    const [state, setState] = useState<{ data: T | null; loading: boolean; error: string | null }>({
        data: null,
        loading: true,
        error: null,
    });
    const latest = useRef(0);

    useEffect(() => {
        const id = ++latest.current;
        load().then(
            (data) => {
                if (id === latest.current) setState({ data, loading: false, error: null });
            },
            (err: unknown) => {
                if (id === latest.current) {
                    setState((prev) => ({ ...prev, loading: false, error: toMessage(err) }));
                }
            },
        );
    }, [load, toMessage]);

    const refresh = useCallback(async () => {
        const id = ++latest.current;
        try {
            const data = await load();
            if (id === latest.current) setState({ data, loading: false, error: null });
        } catch (err) {
            if (id === latest.current) {
                setState((prev) => ({ ...prev, loading: false, error: toMessage(err) }));
            }
        }
    }, [load, toMessage]);

    const setData = useCallback((update: (prev: T | null) => T | null) => {
        setState((prev) => ({ ...prev, data: update(prev.data) }));
    }, []);

    return { ...state, refresh, setData };
}
