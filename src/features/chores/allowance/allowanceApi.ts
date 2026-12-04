import { useCallback } from 'react';
import { queryClient } from '../../../lib/queryClient';
import { sqlNull } from '../../../lib/sql';
import { supabase } from '../../../lib/supabase';
import { useAsyncData } from '../../../lib/useAsyncData';

/*
  Allowance and rewards (allowance_phase49.sql). Row-level security shows each
  person their own points, the Host everyone's, and people who manage someone
  without a login theirs. Every change goes through a function.
*/

export interface AllowanceSettings {
    money_on: boolean;
    rewards_on: boolean;
}

export interface Balance {
    person_id: string;
    display_name: string;
    balance: number;
    earned_this_week: number;
    pending: number;
}

export interface LedgerEntry {
    id: string;
    person_id: string;
    amount: number;
    kind: 'chore' | 'bonus' | 'payout' | 'reward' | 'adjust';
    note: string | null;
    created_at: string;
}

export interface Reward {
    id: string;
    title: string;
    description: string | null;
    cost: number;
    active: boolean;
}

export interface RewardRequest {
    id: string;
    reward_title: string;
    cost: number;
    person_id: string;
    status: 'requested' | 'approved' | 'declined';
    requested_by: string | null;
    requested_at: string;
    decided_at: string | null;
}

const OFF: AllowanceSettings = { money_on: false, rewards_on: false };

/** The household's allowance settings. Cheap, so the Chores page can decide whether to show the tab. */
export function useAllowanceSettings(householdId: string) {
    const load = useCallback(async () => {
        const { data, error } = await supabase
            .from('allowance_settings')
            .select('money_on, rewards_on')
            .eq('household_id', householdId)
            .maybeSingle();
        if (error) throw error;
        return (data ?? OFF) as AllowanceSettings;
    }, [householdId]);
    const { data, loading } = useAsyncData(['allowance-settings', householdId], load);
    return { settings: data ?? OFF, loading };
}

async function fetchAllowance(householdId: string) {
    const [balances, ledger, rewards, requests] = await Promise.all([
        supabase.rpc('points_balances', { hid: householdId }),
        supabase
            .from('points_ledger')
            .select('id, person_id, amount, kind, note, created_at')
            .eq('household_id', householdId)
            .order('created_at', { ascending: false })
            .limit(40),
        supabase.from('rewards').select('id, title, description, cost, active').eq('household_id', householdId).order('cost'),
        supabase
            .from('reward_requests')
            .select('id, reward_title, cost, person_id, status, requested_by, requested_at, decided_at')
            .eq('household_id', householdId)
            .order('requested_at', { ascending: false })
            .limit(30),
    ]);
    for (const result of [balances, ledger, rewards, requests]) if (result.error) throw result.error;
    return {
        balances: (balances.data ?? []) as Balance[],
        ledger: (ledger.data ?? []) as LedgerEntry[],
        rewards: (rewards.data ?? []) as Reward[],
        requests: (requests.data ?? []) as RewardRequest[],
    };
}

export function useAllowance(householdId: string) {
    const load = useCallback(() => fetchAllowance(householdId), [householdId]);
    const { data, loading, error } = useAsyncData(['allowance', householdId], load);
    return {
        balances: data?.balances ?? [],
        ledger: data?.ledger ?? [],
        rewards: data?.rewards ?? [],
        requests: data?.requests ?? [],
        loading,
        error,
    };
}

/** What each chore is worth, for the Host to set: active chores and open pushed chores. */
export function useChoreValues(householdId: string, enabled: boolean) {
    const load = useCallback(async () => {
        const [definitions, oneOffs] = await Promise.all([
            supabase.from('chore_definitions').select('id, title, points').eq('household_id', householdId).eq('active', true).order('title'),
            supabase
                .from('one_off_chores')
                .select('id, title, points, assigned_to, due_on')
                .eq('household_id', householdId)
                .eq('status', 'open')
                .order('due_on'),
        ]);
        if (definitions.error) throw definitions.error;
        if (oneOffs.error) throw oneOffs.error;
        return { definitions: definitions.data ?? [], oneOffs: oneOffs.data ?? [] };
    }, [householdId]);
    const { data, loading } = useAsyncData(['chore-values', householdId], load, undefined, { enabled });
    return { definitions: data?.definitions ?? [], oneOffs: data?.oneOffs ?? [], loading };
}

async function refreshAllowance(householdId: string) {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['allowance', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['allowance-settings', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['chore-values', householdId] }),
    ]);
}

async function call(householdId: string, run: PromiseLike<{ error: unknown }>) {
    const { error } = await run;
    if (error) throw error;
    await refreshAllowance(householdId);
}

export const setAllowanceSettings = (householdId: string, moneyOn: boolean, rewardsOn: boolean) =>
    call(householdId, supabase.rpc('set_allowance_settings', { hid: householdId, money_on_input: moneyOn, rewards_on_input: rewardsOn }));

export const setChorePoints = (householdId: string, definitionId: string, points: number) =>
    call(householdId, supabase.rpc('set_chore_points', { definition_id_input: definitionId, points_input: points }));

export const setOneOffPoints = (householdId: string, oneOffId: string, points: number) =>
    call(householdId, supabase.rpc('set_one_off_points', { one_off_id_input: oneOffId, points_input: points }));

export const addPoints = (householdId: string, personId: string, amount: number, kind: 'bonus' | 'payout' | 'adjust', note: string) =>
    call(householdId, supabase.rpc('add_points', { hid: householdId, person_id_input: personId, amount_input: amount, kind_input: kind, note_input: note }));

export const deletePointsEntry = (householdId: string, entryId: string) =>
    call(householdId, supabase.rpc('delete_points_entry', { entry_id: entryId }));

export const saveReward = (householdId: string, id: string | null, title: string, description: string, cost: number, active: boolean) =>
    call(
        householdId,
        supabase.rpc('save_reward', {
            reward_id_input: sqlNull(id),
            hid: householdId,
            title_input: title,
            description_input: description,
            cost_input: cost,
            active_input: active,
        }),
    );

export const deleteReward = (householdId: string, id: string) => call(householdId, supabase.rpc('delete_reward', { reward_id_input: id }));

export const requestReward = (householdId: string, rewardId: string, personId: string) =>
    call(householdId, supabase.rpc('request_reward', { reward_id_input: rewardId, person_id_input: personId }));

export const decideReward = (householdId: string, requestId: string, approve: boolean) =>
    call(householdId, supabase.rpc('decide_reward', { request_id_input: requestId, approve }));
