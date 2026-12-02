import { useCallback } from 'react';
import { supabase } from '../../../lib/supabase';
import { useAsyncData } from '../../../lib/useAsyncData';
import { fetchMyPersonId } from '../../calendar/calendarApi';
import { listHouseholdMembers } from '../../members/memberApi';
import type { CardLike } from './rewardsCards';

/** A store rewards card (rewards_phase33.sql). Row-level security returns only your own and shared ones. */
export interface RewardCard extends CardLike {
    id: string;
    household_id: string;
    store_id: string | null;
    notes: string | null;
    updated_at: string;
}

export interface RewardCardInput {
    programName: string;
    storeId: string | null;
    memberNumber: string | null;
    barcodeValue: string | null;
    barcodeFormat: string | null;
    points: number | null;
    pointsLabel: string | null;
    expiresOn: string | null;
    notes: string | null;
    shared: boolean;
}

const COLUMNS =
    'id, household_id, owner_id, store_id, program_name, member_number, barcode_value, barcode_format, points, points_label, expires_on, notes, shared, updated_at';

export async function fetchRewardCards(householdId: string): Promise<RewardCard[]> {
    const { data, error } = await supabase
        .from('rewards_cards')
        .select(COLUMNS)
        .eq('household_id', householdId)
        .order('program_name');
    if (error) throw error;
    return data as RewardCard[];
}

function toRow(input: RewardCardInput) {
    return {
        program_name: input.programName.trim(),
        store_id: input.storeId,
        member_number: input.memberNumber?.trim() || null,
        barcode_value: input.barcodeValue?.trim() || null,
        barcode_format: input.barcodeValue?.trim() ? input.barcodeFormat : null,
        points: input.points,
        points_label: input.pointsLabel?.trim() || null,
        expires_on: input.expiresOn || null,
        notes: input.notes?.trim() || null,
        shared: input.shared,
        updated_at: new Date().toISOString(),
    };
}

/** Adds a card for the signed-in person, or changes one of theirs (only owners can). */
export async function saveRewardCard(householdId: string, input: RewardCardInput, cardId?: string): Promise<void> {
    if (cardId) {
        const { error } = await supabase.from('rewards_cards').update(toRow(input)).eq('id', cardId);
        if (error) throw error;
        return;
    }
    const ownerId = await fetchMyPersonId();
    const { error } = await supabase
        .from('rewards_cards')
        .insert({ ...toRow(input), household_id: householdId, owner_id: ownerId });
    if (error) throw error;
}

export async function setCardShared(cardId: string, shared: boolean): Promise<void> {
    const { error } = await supabase
        .from('rewards_cards')
        .update({ shared, updated_at: new Date().toISOString() })
        .eq('id', cardId);
    if (error) throw error;
}

export async function deleteRewardCard(cardId: string): Promise<void> {
    const { error } = await supabase.from('rewards_cards').delete().eq('id', cardId);
    if (error) throw error;
}

const NO_CARDS: RewardCard[] = [];

/** The cards you can see, who you are, and whose each card is. */
export function useRewardCards(householdId: string) {
    const load = useCallback(async () => {
        const [cards, me, members] = await Promise.all([
            fetchRewardCards(householdId),
            fetchMyPersonId(),
            listHouseholdMembers(householdId),
        ]);
        return { cards, me, members };
    }, [householdId]);
    const query = useAsyncData(['rewards', householdId], load);
    const members = query.data?.members;
    const nameOf = useCallback(
        (personId: string) => members?.find((m) => m.person_id === personId)?.display_name ?? 'Someone who left',
        [members],
    );
    return {
        cards: query.data?.cards ?? NO_CARDS,
        me: query.data?.me ?? null,
        nameOf,
        loading: query.loading,
        error: query.error,
        refresh: query.refresh,
    };
}
