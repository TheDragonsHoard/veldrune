import { useCallback } from 'react';
import { queryClient } from '../../../lib/queryClient';
import { sqlNull } from '../../../lib/sql';
import { supabase } from '../../../lib/supabase';
import { useAsyncData } from '../../../lib/useAsyncData';
import type { RepeatFrom } from './homeMath';

/*
  Home maintenance (home_maintenance_phase50.sql). Every member reads the
  household's jobs and their log; writes go through functions. A job coming
  due becomes a pushed chore (one_off_chores.home_task_id), so a change here
  also refreshes the chore board.
*/

export interface HomeJob {
    id: string;
    title: string;
    notes: string | null;
    category: string;
    every_months: number;
    repeat_from: RepeatFrom;
    next_due: string;
    lead_days: number;
    assigned_to: string | null;
    points: number;
    minutes: number | null;
    library_key: string | null;
    active: boolean;
    last_done_on: string | null;
    open_chore_id: string | null;
}

export interface HomeLogEntry {
    id: string;
    task_id: string;
    done_on: string;
    done_by: string | null;
    note: string | null;
    cost_cents: number | null;
    created_at: string;
}

export interface HomeJobInput {
    title: string;
    notes: string;
    category: string;
    everyMonths: number;
    repeatFrom: RepeatFrom;
    nextDue: string;
    leadDays: number;
    assignedTo: string | null;
    points: number;
    minutes: number | null;
    libraryKey: string | null;
    active: boolean;
}

const JOB_COLUMNS =
    'id, title, notes, category, every_months, repeat_from, next_due, lead_days, assigned_to, points, minutes, library_key, active, last_done_on, open_chore_id';

async function fetchHomeJobs(householdId: string) {
    const [jobs, log] = await Promise.all([
        supabase.from('home_tasks').select(JOB_COLUMNS).eq('household_id', householdId).order('next_due'),
        supabase
            .from('home_task_log')
            .select('id, task_id, done_on, done_by, note, cost_cents, created_at')
            .eq('household_id', householdId)
            .order('created_at', { ascending: false })
            .limit(500),
    ]);
    if (jobs.error) throw jobs.error;
    if (log.error) throw log.error;
    return { jobs: (jobs.data ?? []) as HomeJob[], log: (log.data ?? []) as HomeLogEntry[] };
}

const NO_JOBS: HomeJob[] = [];
const NO_LOG: HomeLogEntry[] = [];

export function useHomeJobs(householdId: string) {
    const load = useCallback(() => fetchHomeJobs(householdId), [householdId]);
    const { data, loading, error, refresh } = useAsyncData(['home-jobs', householdId], load);
    return { jobs: data?.jobs ?? NO_JOBS, log: data?.log ?? NO_LOG, loading, error, refresh };
}

async function refreshAfterChange(householdId: string) {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['home-jobs', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['chores', householdId] }),
    ]);
}

export async function saveHomeJob(householdId: string, id: string | null, input: HomeJobInput): Promise<void> {
    const { error } = await supabase.rpc('save_home_task', {
        hid: householdId,
        task_id_input: sqlNull(id),
        title_input: input.title,
        notes_input: sqlNull(input.notes.trim() || null),
        category_input: input.category,
        every_months_input: input.everyMonths,
        repeat_from_input: input.repeatFrom,
        next_due_input: input.nextDue,
        lead_days_input: input.leadDays,
        assigned_to_input: sqlNull(input.assignedTo),
        points_input: input.points,
        minutes_input: sqlNull(input.minutes),
        library_key_input: sqlNull(input.libraryKey),
        active_input: input.active,
    });
    if (error) throw error;
    await refreshAfterChange(householdId);
}

export async function deleteHomeJob(householdId: string, id: string): Promise<void> {
    const { error } = await supabase.rpc('delete_home_task', { task_id_input: id });
    if (error) throw error;
    await refreshAfterChange(householdId);
}

export async function completeHomeJob(
    householdId: string,
    id: string,
    doneOn: string,
    note: string,
    costCents: number | null,
): Promise<void> {
    const { error } = await supabase.rpc('complete_home_task', {
        task_id_input: id,
        done_on_input: doneOn,
        note_input: sqlNull(note.trim() || null),
        cost_cents_input: sqlNull(costCents),
    });
    if (error) throw error;
    await refreshAfterChange(householdId);
}

export async function undoHomeJob(householdId: string, logId: string): Promise<void> {
    const { error } = await supabase.rpc('undo_home_task', { log_id_input: logId });
    if (error) throw error;
    await refreshAfterChange(householdId);
}
