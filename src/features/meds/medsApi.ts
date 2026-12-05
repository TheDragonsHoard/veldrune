import { useCallback, useEffect } from 'react';
import { queryClient } from '../../lib/queryClient';
import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { isoDay } from './medMath';

/*
  Medicines (meds_phase48.sql). Row-level security returns only the medicines
  the viewer may see: their own, those of people who chose them as a
  caregiver, and those of people without a login whom they manage.
*/

export interface Medication {
    id: string;
    household_id: string;
    person_id: string;
    name: string;
    dose: string | null;
    instructions: string | null;
    times: string[];
    days: number[] | null;
    starts_on: string;
    ends_on: string | null;
    supply: number | null;
    refill_at: number | null;
    active: boolean;
}

export interface MedPerson {
    person_id: string;
    display_name: string;
    has_login: boolean;
    can_see: boolean;
    can_choose_caregivers: boolean;
}

export interface DoseRow {
    medication_id: string;
    due_at: string;
    scheduled: boolean;
    status: 'taken' | 'skipped' | null;
    logged_at: string | null;
    logged_by: string | null;
    /** Carried by medication_day() so the overview needs one request. */
    name: string;
    dose: string | null;
    person_id: string;
    person_name: string;
}

export interface Caregiver {
    person_id: string;
    caregiver_id: string;
}

const COLUMNS = 'id, household_id, person_id, name, dose, instructions, times, days, starts_on, ends_on, supply, refill_at, active';

async function fetchMeds(householdId: string) {
    const [meds, people, caregivers] = await Promise.all([
        supabase.from('medications').select(COLUMNS).eq('household_id', householdId).order('name'),
        supabase.rpc('medication_people', { hid: householdId }),
        supabase.from('medication_caregivers').select('person_id, caregiver_id'),
    ]);
    if (meds.error) throw meds.error;
    if (people.error) throw people.error;
    if (caregivers.error) throw caregivers.error;
    return {
        meds: (meds.data ?? []) as Medication[],
        people: (people.data ?? []) as MedPerson[],
        caregivers: (caregivers.data ?? []) as Caregiver[],
    };
}

const NO_MEDS: Medication[] = [];
const NO_PEOPLE: MedPerson[] = [];
const NO_CAREGIVERS: Caregiver[] = [];
const NO_DOSES: DoseRow[] = [];

/** The household's medicines the viewer may see, its people, and who looks after whom. */
export function useMeds(householdId: string) {
    const load = useCallback(() => fetchMeds(householdId), [householdId]);
    const { data, loading, error, refresh } = useAsyncData(['meds', householdId], load);
    return {
        meds: data?.meds ?? NO_MEDS,
        people: data?.people ?? NO_PEOPLE,
        caregivers: data?.caregivers ?? NO_CAREGIVERS,
        loading,
        error,
        refresh,
    };
}

/** One day's doses (medication_day), kept live as anyone marks them. */
export function useMedDay(householdId: string, day: string = isoDay()) {
    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('medication_day', { hid: householdId, day });
        if (error) throw error;
        return (data ?? []) as DoseRow[];
    }, [householdId, day]);
    const { data, loading, error, refresh } = useAsyncData(['med-day', householdId, day], load);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const channel = supabase
            .channel(`med-doses:${householdId}:${crypto.randomUUID()}`)
            // Row-level security decides which changes reach this viewer
            .on('postgres_changes', { event: '*', schema: 'public', table: 'medication_doses' }, () => {
                clearTimeout(timer);
                timer = setTimeout(() => void refresh(), 300);
            })
            .subscribe();
        return () => {
            clearTimeout(timer);
            void supabase.removeChannel(channel);
        };
    }, [householdId, refresh]);

    return { doses: data ?? NO_DOSES, loading, error, refresh };
}

export interface MedicationInput {
    personId: string;
    name: string;
    dose: string;
    instructions: string;
    times: string[];
    days: number[] | null;
    startsOn: string;
    endsOn: string | null;
    supply: number | null;
    refillAt: number | null;
    active: boolean;
}

export async function saveMedication(householdId: string, id: string | null, input: MedicationInput): Promise<void> {
    const { error } = await supabase.rpc('save_medication', {
        medication_id_input: sqlNull(id),
        household_id_input: householdId,
        person_id_input: input.personId,
        name_input: input.name,
        dose_input: input.dose,
        instructions_input: input.instructions,
        times_input: input.times,
        days_input: sqlNull(input.days),
        starts_on_input: input.startsOn,
        ends_on_input: sqlNull(input.endsOn),
        supply_input: sqlNull(input.supply),
        refill_at_input: sqlNull(input.refillAt),
        active_input: input.active,
    });
    if (error) throw error;
    await refreshMeds(householdId);
}

export async function deleteMedication(householdId: string, id: string): Promise<void> {
    const { error } = await supabase.rpc('delete_medication', { medication_id_input: id });
    if (error) throw error;
    await refreshMeds(householdId);
}

export async function logDose(householdId: string, medicationId: string, dueAt: string | null, status: 'taken' | 'skipped') {
    const { error } = await supabase.rpc('log_medication_dose', {
        medication_id_input: medicationId,
        due_at_input: sqlNull(dueAt),
        status_input: status,
    });
    if (error) throw error;
    await refreshMeds(householdId);
}

export async function undoDose(householdId: string, medicationId: string, dueAt: string) {
    const { error } = await supabase.rpc('undo_medication_dose', { medication_id_input: medicationId, due_at_input: dueAt });
    if (error) throw error;
    await refreshMeds(householdId);
}

export async function setCaregivers(householdId: string, personId: string, caregiverIds: string[]) {
    const { error } = await supabase.rpc('set_medication_caregivers', { person_id_input: personId, caregiver_ids: caregiverIds });
    if (error) throw error;
    await refreshMeds(householdId);
}

/** After any change: the medicines (supply), and every loaded day's doses. */
export async function refreshMeds(householdId: string): Promise<void> {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['meds', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['med-day', householdId] }),
    ]);
}
