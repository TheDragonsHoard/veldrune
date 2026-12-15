import { fetchAllRows } from '../../lib/fetchAllRows';
import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';

export type Frequency = 'daily' | 'weekly' | 'monthly';

export const FREQUENCY_LABELS: Record<Frequency, string> = {
    daily: 'Every day',
    weekly: 'Weekly',
    monthly: 'Monthly',
};

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface ChoreDefinition {
    id: string;
    title: string;
    description: string | null;
    frequency: Frequency;
    weekdays: number[] | null;
    month_day: number | null;
    minutes: number | null;
    active: boolean;
    source_library_id: string | null;
}

export interface LibraryChore {
    id: string;
    name: string;
    category: string;
    frequency: Frequency;
    weekdays: number[] | null;
    month_day: number | null;
    minutes: number | null;
}

export type AssignmentStatus = 'proposed' | 'scheduled' | 'done' | 'replaced';

export interface ChoreAssignment {
    id: string;
    schedule_id: string;
    definition_id: string;
    person_id: string;
    due_on: string | null;
    status: AssignmentStatus;
    done_at: string | null;
    done_by: string | null;
}

export interface ChoreSchedule {
    id: string;
    status: string;
    period_start: string;
    period_end: string;
    created_at: string;
}

export interface ChoreInput {
    id: string | null;
    title: string;
    description: string;
    frequency: Frequency;
    weekdays: number[];
    monthDay: number | null;
    minutes: number | null;
    active: boolean;
}

const DEFINITION_COLUMNS =
    'id, title, description, frequency, weekdays, month_day, minutes, active, source_library_id';
const ASSIGNMENT_COLUMNS =
    'id, schedule_id, definition_id, person_id, due_on, status, done_at, done_by';

export async function fetchChoreDefinitions(householdId: string): Promise<ChoreDefinition[]> {
    const { data, error } = await supabase
        .from('chore_definitions')
        .select(DEFINITION_COLUMNS)
        .eq('household_id', householdId)
        .order('title');
    if (error) throw error;
    return (data ?? []) as ChoreDefinition[];
}

export async function fetchLibrary(): Promise<LibraryChore[]> {
    const { data, error } = await supabase
        .from('chore_library')
        .select('id, name, category, frequency, weekdays, month_day, minutes')
        .order('category')
        .order('name');
    if (error) throw error;
    return (data ?? []) as LibraryChore[];
}

/**
 * Visibility is decided by the database: members don't receive proposals. Read in
 * pages, since a year of weekly assignments passes the 1,000-row cap of one request.
 */
export async function fetchChoreAssignments(householdId: string): Promise<ChoreAssignment[]> {
    const rows = await fetchAllRows((from, to) =>
        supabase
            .from('chore_assignments')
            .select(ASSIGNMENT_COLUMNS)
            .eq('household_id', householdId)
            .order('due_on')
            .order('id')
            .range(from, to),
    );
    return rows as ChoreAssignment[];
}

export async function fetchLatestProposal(householdId: string): Promise<ChoreSchedule | null> {
    const { data, error } = await supabase
        .from('chore_schedules')
        .select('id, status, period_start, period_end, created_at')
        .eq('household_id', householdId)
        .eq('status', 'proposed')
        .maybeSingle();
    if (error) throw error;
    return (data as ChoreSchedule | null) ?? null;
}

export async function saveChore(householdId: string, input: ChoreInput): Promise<void> {
    const { error } = await supabase.rpc('save_chore_definition', {
        hid: householdId,
        def_id: sqlNull(input.id),
        title_input: input.title,
        description_input: input.description,
        frequency_input: input.frequency,
        weekdays_input: sqlNull(input.frequency === 'weekly' ? input.weekdays : null),
        month_day_input: sqlNull(input.frequency === 'monthly' ? input.monthDay : null),
        minutes_input: sqlNull(input.minutes),
        active_input: input.active,
    });
    if (error) throw error;
}

export async function addFromLibrary(householdId: string, libraryId: string): Promise<void> {
    const { error } = await supabase.rpc('add_chore_from_library', {
        hid: householdId,
        library_id: libraryId,
    });
    if (error) throw error;
}

export async function deleteChore(definitionId: string): Promise<void> {
    const { error } = await supabase.rpc('delete_chore_definition', { def_id: definitionId });
    if (error) throw error;
}

export async function generateProposal(householdId: string, daysAhead: number): Promise<void> {
    const { error } = await supabase.rpc('generate_schedule_proposal', {
        hid: householdId,
        days_ahead: daysAhead,
    });
    if (error) throw error;
}

export async function updateProposedAssignment(
    assignmentId: string,
    personId: string,
    dueOn: string | null,
): Promise<void> {
    const { error } = await supabase.rpc('update_proposed_assignment', {
        assign_id: assignmentId,
        person_input: personId,
        due_input: sqlNull(dueOn),
    });
    if (error) throw error;
}

export async function discardProposal(scheduleId: string): Promise<void> {
    const { error } = await supabase.rpc('discard_proposal', { sched_id: scheduleId });
    if (error) throw error;
}

/** Approves the schedule. Returns how many people were notified. */
export async function approveProposal(scheduleId: string): Promise<number> {
    const { data, error } = await supabase.rpc('approve_schedule', { sched_id: scheduleId });
    if (error) throw error;
    return (data as number) ?? 0;
}

export async function setChoreDone(assignmentId: string, done: boolean): Promise<void> {
    const { error } = await supabase.rpc('set_chore_done', {
        assign_id: assignmentId,
        done_input: done,
    });
    if (error) throw error;
}

