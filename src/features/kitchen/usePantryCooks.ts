import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { listHouseholdMembers } from '../members/memberApi';
import { fetchRecentCooks, type PantryCook } from './cookingApi';

const NO_COOKS: PantryCook[] = [];
const NO_NAMES = new Map<string, string>();

/** Recently made recipes and what they took from the pantry, with who made them. */
export function usePantryCooks(householdId: string) {
    const load = useCallback(async () => {
        const [cooks, members] = await Promise.all([
            fetchRecentCooks(householdId),
            listHouseholdMembers(householdId),
        ]);
        const names = new Map(members.map((m) => [m.person_id, m.display_name]));
        return { cooks, names };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(['pantry-cooks', householdId], load);

    return {
        cooks: data?.cooks ?? NO_COOKS,
        names: data?.names ?? NO_NAMES,
        loading,
        error,
        refresh,
    };
}
