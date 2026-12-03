import { useCallback } from 'react';
import { useAsyncData } from '../../../lib/useAsyncData';
import type { CropInfo, Library } from './types';

export type { AnimalSafety, CropInfo, Evidence, Library, Variety } from './types';

/**
 * The whole library, downloaded the first time a crop page or the library is
 * opened (it's large and nothing else needs it).
 */
export async function loadLibrary(): Promise<Library> {
    const [v1, v2, fruits, herbs] = await Promise.all([
        import('./vegetables1'),
        import('./vegetables2'),
        import('./fruits'),
        import('./herbs'),
    ]);
    return { ...v1.VEGETABLES_1, ...v2.VEGETABLES_2, ...fruits.FRUITS, ...herbs.HERBS };
}

/** The library, kept for the whole session once loaded. */
export function useLibrary() {
    const load = useCallback(() => loadLibrary(), []);
    const query = useAsyncData(['garden-library'], load, undefined, { staleTime: Infinity, refetchOnWindowFocus: false });
    return { library: query.data, loading: query.loading, error: query.error };
}

export function infoFor(library: Library | null | undefined, key: string): CropInfo | undefined {
    return library?.[key];
}
