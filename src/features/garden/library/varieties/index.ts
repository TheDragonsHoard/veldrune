import { useCallback } from 'react';
import { useAsyncData } from '../../../../lib/useAsyncData';
import type { Variety } from '../types';
import { loadVarieties } from './load';

export { hasCuratedVarieties, loadVarieties } from './load';

const NONE: Variety[] = [];

export function useVarieties(cropKey: string) {
    const load = useCallback(() => loadVarieties(cropKey), [cropKey]);
    const query = useAsyncData(['garden-variety-library', cropKey], load, undefined, { staleTime: Infinity, refetchOnWindowFocus: false });
    return { varieties: query.data ?? NONE, loading: query.loading };
}
