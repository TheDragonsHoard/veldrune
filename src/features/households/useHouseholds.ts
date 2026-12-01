import { useAsyncData } from '../../lib/useAsyncData';
import { fetchHouseholds, type Household } from './householdApi';

const NO_HOUSEHOLDS: Household[] = [];

export function useHouseholds() {
    const { data, loading, error, refresh } = useAsyncData(['households'], fetchHouseholds, undefined, { staleTime: 5 * 60_000 });
    return { households: data ?? NO_HOUSEHOLDS, loading, error, refresh };
}
