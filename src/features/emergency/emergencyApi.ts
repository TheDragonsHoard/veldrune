import { useCallback } from 'react';
import type { Json } from '../../lib/database.types';
import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { cardFromRow, type EmergencyCard } from './emergencyMath';

/*
  Emergency info cards (emergency_cards_phase56.sql). emergency_cards(hid)
  lists everyone in the household with what the viewer may read: the card
  when it's shared with the household (or the viewer is the person or
  manages them), their allergies and diets, and their medicines and health
  conditions only when the person allowed it or the viewer may see them anyway.
*/

export interface CardMedicine {
    name: string;
    dose: string | null;
    instructions: string | null;
    as_needed: boolean;
}

export interface EmergencyPerson {
    person_id: string;
    display_name: string;
    has_login: boolean;
    can_edit: boolean;
    /** False when the card is private (or not filled in) for this viewer. */
    visible: boolean;
    card: EmergencyCard | null;
    diets: string[];
    allergies: string[];
    avoid: string[];
    conditions: string[];
    custom_conditions: string[];
    /** Null when the viewer may not see them. */
    medicines: CardMedicine[] | null;
}

async function fetchCards(householdId: string): Promise<EmergencyPerson[]> {
    const { data, error } = await supabase.rpc('emergency_cards', { hid: householdId });
    if (error) throw error;
    return (data ?? []).map((row) => ({
        ...row,
        card: cardFromRow(row.card),
        diets: row.diets ?? [],
        allergies: row.allergies ?? [],
        avoid: row.avoid ?? [],
        conditions: row.conditions ?? [],
        custom_conditions: row.custom_conditions ?? [],
        medicines: Array.isArray(row.medicines) ? (row.medicines as unknown as CardMedicine[]) : null,
    }));
}

/** Everyone's card in a household, as the viewer may read them. Kept offline with the rest of the cache. */
export function useEmergencyCards(householdId: string | null) {
    const load = useCallback(async () => (householdId ? fetchCards(householdId) : []), [householdId]);
    return useAsyncData(['emergency', householdId], load, undefined, { enabled: !!householdId });
}

/** Saves a card as its person, or as someone who manages them. */
export async function saveEmergencyCard(personId: string, card: EmergencyCard): Promise<void> {
    const payload: EmergencyCard = { ...card };
    delete payload.updated_at;
    const { error } = await supabase.rpc('save_emergency_card', { person_id_input: personId, card_input: payload as unknown as Json });
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: ['emergency'] });
}
