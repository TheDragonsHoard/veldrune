import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { getErrorMessage } from '../../lib/auth';
import { fetchMyPersonId } from '../calendar/calendarApi';

export type PetSpecies = 'dog' | 'cat' | 'other';
export type RoutineKind = 'feed' | 'medication' | 'puppy_pads' | 'litter' | 'other';
export type TimeOfDay = 'morning' | 'midday' | 'evening' | 'night' | 'anytime';
export type RoutineFrequency = 'daily' | 'weekly';

/** Labels offered when logging an extra feeding. Kept in step with the app, not the database. */
export const EXTRA_FEED_LABELS = ['Extra feeding', 'Treat', 'Snack', 'Meal'] as const;
export type ExtraFeedLabel = (typeof EXTRA_FEED_LABELS)[number];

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
    /** Who the pet belongs to (pet_owner_phase57). The Host sets it; pet chores default to them. */
    owner_id: string | null;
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
    /** The pantry item each time uses (pet_pantry_phase32.sql), and how much. */
    pantry_item_id: string | null;
    pantry_amount: number | null;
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
    /** Only the Host's answer is kept; everyone else's is left as it was. */
    ownerId: string | null;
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
    /** Take this much of this pantry item each time it's done; null for nothing. */
    pantryItemId: string | null;
    pantryAmount: number | null;
}

export interface ExtraFeedingInput {
    petId: string;
    /** Local calendar day, as YYYY-MM-DD */
    day: string;
    /** The moment the feeding happened */
    doneAt: string;
    label: ExtraFeedLabel;
    note: string | null;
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
        .select('id, name, species, notes, owner_id')
        .eq('household_id', householdId)
        .order('name');
    if (error) throw error;
    return (data ?? []) as Pet[];
}

export async function fetchRoutines(householdId: string): Promise<Routine[]> {
    const { data, error } = await supabase
        .from('pet_routines')
        .select('id, pet_id, kind, title, detail, time_of_day, frequency, weekdays, sort_order, active, pantry_item_id, pantry_amount')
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
        pet_id_input: sqlNull(input.id),
        name_input: input.name,
        species_input: input.species,
        notes_input: input.notes,
        owner_input: sqlNull(input.ownerId),
    });
    if (error) throw error;
}

export async function deletePet(petId: string): Promise<void> {
    const { error } = await supabase.rpc('delete_pet', { pet_id_input: petId });
    if (error) throw error;
}

export async function saveRoutine(householdId: string, input: RoutineInput): Promise<void> {
    const { data: routineId, error } = await supabase.rpc('save_pet_routine', {
        hid: householdId,
        routine_id_input: sqlNull(input.id),
        pet_id_input: input.petId,
        kind_input: input.kind,
        title_input: input.title,
        detail_input: input.detail,
        time_input: input.timeOfDay,
        frequency_input: input.frequency,
        weekdays_input: sqlNull(input.frequency === 'weekly' ? input.weekdays : null),
        sort_input: input.sortOrder,
        active_input: input.active,
    });
    if (error) throw error;

    // What it uses from the pantry: each time the task is logged, that much comes out
    const { error: pantryError } = await supabase.rpc('set_routine_pantry', {
        routine_id_input: routineId as string,
        pantry_item_input: sqlNull(input.pantryItemId),
        amount_input: sqlNull(input.pantryItemId ? input.pantryAmount : null),
    });
    if (pantryError) throw pantryError;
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
        note_input: sqlNull(note),
        force_input: force,
    });
    if (error) throw error;
}

/** Logs a feeding outside the planned schedule, at the time given. */
export async function logExtraFeeding(input: ExtraFeedingInput): Promise<void> {
    const { error } = await supabase.rpc('log_extra_pet_feeding', {
        pet_id_input: input.petId,
        day_input: input.day,
        note_input: sqlNull(input.note),
        done_at_input: input.doneAt,
        label_input: input.label,
    });
    if (error) throw error;
}

export async function undoLog(logId: string): Promise<void> {
    const { error } = await supabase.rpc('undo_pet_log', { log_id_input: logId });
    if (error) throw error;
}

/** Tables whose changes affect the Pets board. Published by realtime_pets_phase17.sql. */
const LIVE_TABLES = ['pet_logs', 'one_off_chores', 'pet_routines', 'pets'] as const;

/**
 * Calls onChange whenever something on the household's Pets board may have changed:
 * a task logged or undone, a pushed chore finished on the Chores page, or a routine edited.
 * Inserts and updates are filtered to the household. Deletes can't be filtered by
 * Realtime, so any delete triggers onChange; a reload is cheap. Returns a cleanup function.
 */
export function subscribeToPetChanges(householdId: string, onChange: () => void): () => void {
    let channel = supabase.channel(`pets:${householdId}:${crypto.randomUUID()}`);

    for (const table of LIVE_TABLES) {
        channel = channel
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table, filter: `household_id=eq.${householdId}` },
                onChange,
            )
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table, filter: `household_id=eq.${householdId}` },
                onChange,
            )
            .on('postgres_changes', { event: 'DELETE', schema: 'public', table }, onChange);
    }

    channel.subscribe();
    return () => {
        void supabase.removeChannel(channel);
    };
}

export { fetchMyPersonId };
