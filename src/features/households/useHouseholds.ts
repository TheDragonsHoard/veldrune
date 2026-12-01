import { useAsyncData } from '../../lib/useAsyncData';
import { fetchHouseholds, type Household } from './householdApi';

const NO_HOUSEHOLDS: Household[] = [];

export function useHouseholds() {
    const { data, loading, error, refresh } = useAsyncData(fetchHouseholds);
    return { households: data ?? NO_HOUSEHOLDS, loading, error, refresh };
}
