import { supabase } from '../../lib/supabase';
import { getErrorMessage } from '../../lib/auth';
import { fetchMyPersonId } from '../calendar/calendarApi';

export type PetSpecies = 'dog' | 'cat' | 'other';
export type RoutineKind = 'feed' | 'medication' | 'puppy_pads' | 'litter' | 'other';
export type TimeOfDay = 'morning' | 'midday' | 'evening' | 'night' | 'anytime';
export type RoutineFrequency = 'daily' | 'weekly';

export const SPECIES_LABELS: Record<PetSpecies, string> = {
    dog: 'Dog',
    cat: 'Cat',
    other: 'Other',
};

export const KIND_LABELS: Record<RoutineKind, string> = {
    feed: 'Feeding',
    medication: 'Medication',
    puppy_pads: 'Puppy pads',
    litter: 'Litter box',
    other: 'Other',
};

export const TIME_LABELS: Record<TimeOfDay, string> = {
    morning: 'Morning',
    midday: 'Midday',
    evening: 'Evening',
    night: 'Night',
    anytime: 'Any time',
};

export const TIME_ORDER: TimeOfDay[] = ['morning', 'midday', 'evening', 'night', 'anytime'];

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface Pet {
    id: string;
    name: string;
    species: PetSpecies;
    notes: string | null;
}

export interface Routine {
    id: string;
    pet_id: string;
    kind: RoutineKind;
    title: string;
    detail: string | null;
    time_of_day: TimeOfDay;
    frequency: RoutineFrequency;
    weekdays: number[] | null;
    sort_order: number;
    active: boolean;
}

export interface PetLog {
    id: string;
    routine_id: string | null;
    pet_id: string;
    kind: RoutineKind;
    title: string;
    done_at: string;
    done_by: string | null;
    logged_on: string;
    note: string | null;
}

export interface PetInput {
    id: string | null;
    name: string;
    species: PetSpecies;
    notes: string;
}

export interface RoutineInput {
    id: string | null;
    petId: string;
    kind: RoutineKind;
    title: string;
    detail: string;
    timeOfDay: TimeOfDay;
    frequency: RoutineFrequency;
    weekdays: number[];
    sortOrder: number;
    active: boolean;
}

/** Reads the message from Supabase errors, which aren't always Error instances. */
export function messageOf(err: unknown): string {
    if (err && typeof err === 'object' && 'message' in err) {
        const message = (err as { message: unknown }).message;
        if (typeof message === 'string' && message.length > 0) return message;
    }
    return getErrorMessage(err);
}

export async function fetchPets(householdId: string): Promise<Pet[]> {
    const { data, error } = await supabase
        .from('pets')
        .select('id, name, species, notes')
        .eq('household_id', householdId)
        .order('name');
    if (error) throw error;
    return (data ?? []) as Pet[];
}

export async function fetchRoutines(householdId: string): Promise<Routine[]> {
    const { data, error } = await supabase
        .from('pet_routines')
        .select('id, pet_id, kind, title, detail, time_of_day, frequency, weekdays, sort_order, active')
        .eq('household_id', householdId)
        .order('sort_order')
        .order('title');
    if (error) throw error;
    return (data ?? []) as Routine[];
}

export async function fetchLogsOn(householdId: string, day: string): Promise<PetLog[]> {
    const { data, error } = await supabase
        .from('pet_logs')
        .select('id, routine_id, pet_id, kind, title, done_at, done_by, logged_on, note')
        .eq('household_id', householdId)
        .eq('logged_on', day)
        .order('done_at');
    if (error) throw error;
    return (data ?? []) as PetLog[];
}

export async function setupDefaultPets(householdId: string): Promise<void> {
    const { error } = await supabase.rpc('add_default_pets', { hid: householdId });
    if (error) throw error;
}

export async function savePet(householdId: string, input: PetInput): Promise<void> {
    const { error } = await supabase.rpc('save_pet', {
        hid: householdId,
        pet_id_input: input.id,
        name_input: input.name,
        species_input: input.species,
        notes_input: input.notes,
    });
    if (error) throw error;
}

export async function saveRoutine(householdId: string, input: RoutineInput): Promise<void> {
    const { error } = await supabase.rpc('save_pet_routine', {
        hid: householdId,
        routine_id_input: input.id,
        pet_id_input: input.petId,
        kind_input: input.kind,
        title_input: input.title,
        detail_input: input.detail,
        time_input: input.timeOfDay,
        frequency_input: input.frequency,
        weekdays_input: input.frequency === 'weekly' ? input.weekdays : null,
        sort_input: input.sortOrder,
        active_input: input.active,
    });
    if (error) throw error;
}

export async function deleteRoutine(routineId: string): Promise<void> {
    const { error } = await supabase.rpc('delete_pet_routine', { routine_id_input: routineId });
    if (error) throw error;
}

/** Throws an error containing ALREADY_LOGGED if the task was already done that day. */
export async function logRoutine(
    routineId: string,
    day: string,
    note: string | null,
    force: boolean,
): Promise<void> {
    const { error } = await supabase.rpc('log_pet_care', {
        routine_id_input: routineId,
        day_input: day,
        note_input: note,
        force_input: force,
    });
    if (error) throw error;
}

export async function logExtraFeeding(petId: string, day: string, note: string | null): Promise<void> {
    const { error } = await supabase.rpc('log_extra_pet_feeding', {
        pet_id_input: petId,
        day_input: day,
        note_input: note,
    });
    if (error) throw error;
}

export async function undoLog(logId: string): Promise<void> {
    const { error } = await supabase.rpc('undo_pet_log', { log_id_input: logId });
    if (error) throw error;
}

export { fetchMyPersonId };
