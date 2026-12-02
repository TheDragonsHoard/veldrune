import { QueryClient } from '@tanstack/react-query';

/**
 * The app's one data cache (TanStack Query). Pages that ask for the same data,
 * by the same key, share one copy and one request.
 *
 * - A page shows cached data instantly, then refreshes it in the background, so
 *   moving between pages is quick and still current. Rarely changing data (households,
 *   permissions) opts into a longer fresh window where it's loaded.
 * - Requests for the same key at the same time share one request.
 * - Coming back to the tab refreshes what's on screen.
 * - A failed request is retried once before showing an error.
 * - Unused data is kept for a day, so pages still have it to show offline
 *   (lib/offlineCache.ts saves it on the phone).
 *
 * The cache is cleared whenever the signed-in person changes (see AuthProvider).
 */
export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 0,
            gcTime: 24 * 60 * 60_000,
            retry: 1,
            refetchOnWindowFocus: true,
        },
    },
});
