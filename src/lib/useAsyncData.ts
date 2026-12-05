import { hashKey, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useCallback } from 'react';
import { getErrorMessage } from './auth';

export interface AsyncData<T> {
    /** The loaded value, or null until the first load finishes. */
    data: T | null;
    /** True until there's data (or an error) for this key. */
    loading: boolean;
    error: string | null;
    /** Loads again. Resolves once the new data (or error) is in place. */
    refresh: () => Promise<void>;
    /** Changes the cached data locally, for example after marking something read. */
    setData: (update: (prev: T | null) => T | null) => void;
}

export interface AsyncDataOptions {
    /** How long data counts as fresh. Defaults to 0: refresh in the background on every use. */
    staleTime?: number;
    /** Refresh when the person comes back to the tab. Defaults to true. */
    refetchOnWindowFocus?: boolean;
    /** False holds the load (nothing to ask for yet). Defaults to true. */
    enabled?: boolean;
}

/**
 * Loads data through the shared cache (TanStack Query).
 *
 * - `queryKey` names the data and must include every input `load` uses, such as
 *   ['recipes', householdId]. Every component using the same key shares one copy
 *   and one request, and refresh() from any of them updates all of them.
 * - `toMessage` turns an error into text; pass a module-level function.
 */
export function useAsyncData<T>(
    queryKey: QueryKey,
    load: () => Promise<T>,
    toMessage: (err: unknown) => string = getErrorMessage,
    options: AsyncDataOptions = {},
): AsyncData<T> {
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey,
        queryFn: load,
        staleTime: options.staleTime,
        refetchOnWindowFocus: options.refetchOnWindowFocus,
        enabled: options.enabled,
    });

    const { refetch } = query;
    const refresh = useCallback(async () => {
        await refetch();
    }, [refetch]);

    // The key's hash is stable across renders, unlike the array itself
    const keyHash = hashKey(queryKey);
    const setData = useCallback(
        (update: (prev: T | null) => T | null) => {
            const key = JSON.parse(keyHash) as QueryKey;
            queryClient.setQueryData<T>(key, (prev) => update(prev ?? null) ?? undefined);
        },
        [queryClient, keyHash],
    );

    return {
        data: query.data ?? null,
        // A disabled query (nothing to ask for yet) isn't loading: it's waiting
        loading: query.isPending && query.fetchStatus !== 'idle',
        error: query.error ? toMessage(query.error) : null,
        refresh,
        setData,
    };
}
