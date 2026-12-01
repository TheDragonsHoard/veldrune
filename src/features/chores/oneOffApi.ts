import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { shiftDays, todayIso } from './choreUtils';

export interface OneOffChore {
    id: string;
    title: string;
    notes: string | null;
    assigned_to: string;
    due_on: string;
    status: 'open' | 'done';
    created_by: string | null;
    done_at: string | null;
    done_by: string | null;
    /** The pet task this chore was pushed from, if any. Finishing one finishes the other. */
    pet_routine_id: string | null;
}

export interface PushChoreInput {
    householdId: string;
    personId: string;
    title: string;
    notes: string;
    dueOn: string;
    /** Links the chore to a pet task, so finishing either one finishes both. */
    petRoutineId?: string | null;
}

/** Pushed chores from yesterday onward, so recent ones stay visible. */
export async function fetchOneOffs(householdId: string): Promise<OneOffChore[]> {
    const { data, error } = await supabase
        .from('one_off_chores')
        .select('id, title, notes, assigned_to, due_on, status, created_by, done_at, done_by, pet_routine_id')
        .eq('household_id', householdId)
        .gte('due_on', shiftDays(todayIso(), -1))
        .order('due_on');
    if (error) throw error;
    return (data ?? []) as OneOffChore[];
}

export async function pushOneOff(input: PushChoreInput): Promise<void> {
    const { error } = await supabase.rpc('push_one_off_chore', {
        hid: input.householdId,
        person_input: input.personId,
        title_input: input.title,
        notes_input: sqlNull(input.notes || null),
        due_input: input.dueOn,
        routine_input: sqlNull(input.petRoutineId ?? null),
    });
    if (error) throw error;
}

export async function setOneOffDone(choreId: string, done: boolean): Promise<void> {
    const { error } = await supabase.rpc('set_one_off_done', {
        assign_id: choreId,
        done_input: done,
    });
    if (error) throw error;
}

export async function deleteOneOff(choreId: string): Promise<void> {
    const { error } = await supabase.rpc('delete_one_off_chore', { chore_id: choreId });
    if (error) throw error;
}
