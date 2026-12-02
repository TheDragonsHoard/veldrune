import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { listHouseholdMembers, type HouseholdMember } from '../members/memberApi';
import { fetchBalances, fetchMonth, fetchSettlements, fetchSetup } from './budgetApi';

const NO_MEMBERS: HouseholdMember[] = [];

/** Household members and who's viewing, for names and "your share". */
export function useBudgetPeople(householdId: string) {
    const load = useCallback(async () => {
        const [members, me] = await Promise.all([listHouseholdMembers(householdId), fetchMyPersonId()]);
        return { members, me };
    }, [householdId]);
    const { data, loading, error } = useAsyncData(['budget-people', householdId], load);

    const members = data?.members ?? NO_MEMBERS;
    const nameOf = useCallback(
        (personId: string) => members.find((m) => m.person_id === personId)?.display_name ?? 'Someone who left',
        [members],
    );
    return { members, me: data?.me ?? null, nameOf, loading, error };
}

export function useBudgetMonth(householdId: string, month: string) {
    const load = useCallback(() => fetchMonth(householdId, month), [householdId, month]);
    return useAsyncData(['budget-month', householdId, month], load);
}

export function useBudgetSetup(householdId: string) {
    const load = useCallback(() => fetchSetup(householdId), [householdId]);
    return useAsyncData(['budget-setup', householdId], load);
}

export function useBudgetBalances(householdId: string) {
    const load = useCallback(() => fetchBalances(householdId), [householdId]);
    return useAsyncData(['budget-balances', householdId], load);
}

export function useSettlements(householdId: string) {
    const load = useCallback(() => fetchSettlements(householdId), [householdId]);
    return useAsyncData(['budget-settlements', householdId], load);
}
