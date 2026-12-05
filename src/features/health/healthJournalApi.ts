import { useCallback } from 'react';
import { queryClient } from '../../lib/queryClient';
import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';

export type HealthEntryKind = 'episode' | 'note' | 'question';

export interface HealthEntry {
    id: string;
    kind: HealthEntryKind;
    occurred_on: string;
    title: string;
    details: string | null;
    event_id: string | null;
    medication_id: string | null;
    resolved_at: string | null;
}

export interface HealthAppointment {
    id: string;
    title: string;
    starts_at: string;
    health_person_id: string | null;
}

export interface HealthJournalData {
    entries: HealthEntry[];
    appointments: HealthAppointment[];
}

/**
 * A person's health journal (health_journal_phase59): episodes, notes and
 * questions for a doctor, each optionally linked to a calendar appointment.
 * Row-level security shows only the person's own journal and, to those who
 * manage them, the journal of someone they look after.
 */
export async function fetchHealthJournal(householdId: string, personId: string): Promise<HealthJournalData> {
    const [entries, appointments] = await Promise.all([
        supabase
            .from('health_journal')
            .select('id, kind, occurred_on, title, details, event_id, medication_id, resolved_at')
            .eq('household_id', householdId)
            .eq('person_id', personId)
            .order('occurred_on', { ascending: false })
            .limit(200),
        supabase
            .from('events')
            .select('id, title, starts_at, health_person_id')
            .eq('household_id', householdId)
            .eq('health_person_id', personId)
            .gte('starts_at', new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString())
            .order('starts_at')
            .limit(60),
    ]);
    if (entries.error) throw entries.error;
    if (appointments.error) throw appointments.error;
    return {
        entries: (entries.data ?? []) as HealthEntry[],
        appointments: (appointments.data ?? []) as HealthAppointment[],
    };
}

export function useHealthJournal(householdId: string, personId: string | null) {
    const load = useCallback(
        () => (personId ? fetchHealthJournal(householdId, personId) : Promise.resolve({ entries: [], appointments: [] })),
        [householdId, personId],
    );
    const query = useAsyncData(['health-journal', householdId, personId], load);
    return {
        entries: query.data?.entries ?? [],
        appointments: query.data?.appointments ?? [],
        loading: query.loading,
        error: query.error,
        refresh: query.refresh,
    };
}

export interface HealthPerson {
    person_id: string;
    display_name: string;
    is_me: boolean;
    /** The person, or whoever looks after them, may change the morning nudge. */
    can_edit: boolean;
    morning_nudge: boolean;
}

/** Whose journals the viewer may open: their own, and anyone who named them a caregiver. */
export async function fetchHealthJournalPeople(householdId: string): Promise<HealthPerson[]> {
    const { data, error } = await supabase.rpc('health_journal_people', { hid: householdId });
    if (error) throw error;
    return (data ?? []) as HealthPerson[];
}

export function useHealthJournalPeople(householdId: string) {
    const query = useAsyncData(['health-journal-people', householdId], () => fetchHealthJournalPeople(householdId));
    return {
        people: query.data ?? [],
        loading: query.loading,
        error: query.error,
        refresh: query.refresh,
    };
}

export async function refreshHealthJournalPeople(householdId: string): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: ['health-journal-people', householdId] });
}

/** The morning nudge is off unless the person (or whoever looks after them) asks for it. */
export async function setHealthMorningNudge(personId: string, on: boolean): Promise<void> {
    const { error } = await supabase.rpc('set_health_morning_nudge', {
        person_input: personId,
        on_input: on,
    });
    if (error) throw error;
}

export async function refreshHealthJournal(householdId: string, personId: string): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: ['health-journal', householdId, personId] });
}

export async function saveHealthEntry(input: {
    householdId: string;
    personId: string;
    id: string | null;
    kind: HealthEntryKind;
    day: string;
    title: string;
    details: string;
    eventId: string | null;
    medicationId: string | null;
}): Promise<void> {
    const { error } = await supabase.rpc('save_health_journal_entry', {
        hid: input.householdId,
        person_input: input.personId,
        entry_id_input: sqlNull(input.id),
        kind_input: input.kind,
        day_input: input.day,
        title_input: input.title,
        details_input: input.details,
        event_input: sqlNull(input.eventId),
        medication_input: sqlNull(input.medicationId),
    });
    if (error) throw error;
    await refreshHealthJournal(input.householdId, input.personId);
}

export async function deleteHealthEntry(householdId: string, personId: string, id: string): Promise<void> {
    const { error } = await supabase.rpc('delete_health_journal_entry', { entry_id_input: id });
    if (error) throw error;
    await refreshHealthJournal(householdId, personId);
}

export async function setHealthEntryResolved(
    householdId: string,
    personId: string,
    id: string,
    resolved: boolean,
): Promise<void> {
    const { error } = await supabase.rpc('set_health_journal_resolved', {
        entry_id_input: id,
        resolved_input: resolved,
    });
    if (error) throw error;
    await refreshHealthJournal(householdId, personId);
}

/** An appointment added from the journal is an ordinary household calendar event. */
export async function refreshAppointments(householdId: string): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: ['health-journal', householdId] });
    await queryClient.invalidateQueries({ queryKey: ['events', householdId] });
}
