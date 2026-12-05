import { useCallback } from 'react';
import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { queryClient } from '../../lib/queryClient';

export interface PetCondition {
    id: string;
    pet_id: string;
    name: string;
    notes: string | null;
}

export interface PetMedication {
    id: string;
    pet_id: string;
    name: string;
    dose: string | null;
    instructions: string | null;
    schedule: string | null;
}

export interface PetCaregiver {
    pet_id: string;
    person_id: string;
}

export interface PetMedicalData {
    conditions: PetCondition[];
    medications: PetMedication[];
    caregivers: PetCaregiver[];
}

/**
 * A pet's medical information (pet_medical_phase58). Row-level security decides
 * whose it is: the owner, chosen caregivers and managers see it; nobody else
 * gets a row.
 */
export async function fetchPetMedical(householdId: string): Promise<PetMedicalData> {
    const [conditions, medications, caregivers] = await Promise.all([
        supabase.from('pet_conditions').select('id, pet_id, name, notes').eq('household_id', householdId).order('name'),
        supabase
            .from('pet_medications')
            .select('id, pet_id, name, dose, instructions, schedule')
            .eq('household_id', householdId)
            .order('name'),
        supabase.from('pet_caregivers').select('pet_id, person_id'),
    ]);
    if (conditions.error) throw conditions.error;
    if (medications.error) throw medications.error;
    if (caregivers.error) throw caregivers.error;
    return {
        conditions: (conditions.data ?? []) as PetCondition[],
        medications: (medications.data ?? []) as PetMedication[],
        caregivers: (caregivers.data ?? []) as PetCaregiver[],
    };
}

export function usePetMedical(householdId: string) {
    const load = useCallback(() => fetchPetMedical(householdId), [householdId]);
    const query = useAsyncData(['pet-medical', householdId], load);
    return {
        conditions: query.data?.conditions ?? [],
        medications: query.data?.medications ?? [],
        caregivers: query.data?.caregivers ?? [],
        loading: query.loading,
        error: query.error,
        refresh: query.refresh,
    };
}

async function refresh(householdId: string) {
    await queryClient.invalidateQueries({ queryKey: ['pet-medical', householdId] });
}

export async function savePetCondition(
    householdId: string,
    petId: string,
    id: string | null,
    name: string,
    notes: string,
): Promise<void> {
    const { error } = await supabase.rpc('save_pet_condition', {
        hid: householdId,
        pet_id_input: petId,
        condition_id_input: sqlNull(id),
        name_input: name,
        notes_input: notes,
    });
    if (error) throw error;
    await refresh(householdId);
}

export async function deletePetCondition(householdId: string, id: string): Promise<void> {
    const { error } = await supabase.rpc('delete_pet_condition', { condition_id_input: id });
    if (error) throw error;
    await refresh(householdId);
}

export async function savePetMedication(
    householdId: string,
    petId: string,
    id: string | null,
    name: string,
    dose: string,
    instructions: string,
    schedule: string,
): Promise<void> {
    const { error } = await supabase.rpc('save_pet_medication', {
        hid: householdId,
        pet_id_input: petId,
        medication_id_input: sqlNull(id),
        name_input: name,
        dose_input: dose,
        instructions_input: instructions,
        schedule_input: schedule,
    });
    if (error) throw error;
    await refresh(householdId);
}

export async function deletePetMedication(householdId: string, id: string): Promise<void> {
    const { error } = await supabase.rpc('delete_pet_medication', { medication_id_input: id });
    if (error) throw error;
    await refresh(householdId);
}

export async function setPetCaregivers(householdId: string, petId: string, personIds: string[]): Promise<void> {
    const { error } = await supabase.rpc('set_pet_caregivers', {
        pet_id_input: petId,
        person_ids: personIds,
    });
    if (error) throw error;
    await refresh(householdId);
}
