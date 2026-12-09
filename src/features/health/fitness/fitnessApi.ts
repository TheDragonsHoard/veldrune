import { useCallback } from 'react';
import { queryClient } from '../../../lib/queryClient';
import { asRows } from '../../../lib/sql';
import { supabase } from '../../../lib/supabase';
import { useAsyncData } from '../../../lib/useAsyncData';
import { fetchMyPersonId } from '../../calendar/calendarApi';
import type { Felt, GoalKind } from './workoutMath';

/**
 * Goals and workouts (health_fitness_phase80).
 *
 * Everything here reads under ['fitness', …], so one change refreshes the lot.
 * Row-level security decides who sees what: your goals (and, when you share
 * them, the Host's), the household's shared goal, and your own routines and
 * sessions. The app never names another person in a query.
 */

const GOAL_COLUMNS =
    'id, person_id, kind, title, start_value, current_value, target_value, target_unit, target_date, notes, status, completed_at, created_at';

export interface Goal {
    id: string;
    personId: string;
    kind: GoalKind;
    title: string;
    startValue: number | null;
    currentValue: number | null;
    targetValue: number | null;
    targetUnit: string | null;
    targetDate: string | null;
    notes: string | null;
    status: 'active' | 'done' | 'paused';
    completedAt: string | null;
    createdAt: string;
}

function num(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function text(value: unknown): string | null {
    return typeof value === 'string' ? value : null;
}

export async function fetchGoals(): Promise<Goal[]> {
    // No person filter: row-level security decides, which is how a Host sees a
    // member's goals only when that member shared them.
    const { data, error } = await supabase
        .from('health_goals')
        .select(GOAL_COLUMNS)
        .order('created_at', { ascending: false });
    if (error) throw error;
    return asRows<Record<string, unknown>>(data).map((row) => ({
        id: String(row.id),
        personId: String(row.person_id),
        kind: (row.kind ?? 'other') as GoalKind,
        title: String(row.title ?? ''),
        startValue: num(row.start_value),
        currentValue: num(row.current_value),
        targetValue: num(row.target_value),
        targetUnit: text(row.target_unit),
        targetDate: text(row.target_date),
        notes: text(row.notes),
        status: (row.status ?? 'active') as Goal['status'],
        completedAt: text(row.completed_at),
        createdAt: String(row.created_at ?? ''),
    }));
}

export function useGoals() {
    const query = useAsyncData(['fitness', 'goals'], fetchGoals);
    return { goals: query.data ?? [], loading: query.loading, error: query.error };
}

export interface GoalInput {
    id?: string;
    kind: GoalKind;
    title: string;
    startValue: number | null;
    currentValue: number | null;
    targetValue: number | null;
    targetUnit: string | null;
    targetDate: string | null;
    notes: string | null;
}

export async function saveGoal(input: GoalInput): Promise<void> {
    const me = await fetchMyPersonId();
    const row = {
        person_id: me,
        kind: input.kind,
        title: input.title.trim().slice(0, 120),
        start_value: input.startValue,
        current_value: input.currentValue,
        target_value: input.targetValue,
        target_unit: input.targetUnit?.trim().slice(0, 20) || null,
        target_date: input.targetDate || null,
        notes: input.notes?.trim().slice(0, 1000) || null,
        updated_at: new Date().toISOString(),
    };
    const { error } = input.id
        ? await supabase.from('health_goals').update(row).eq('id', input.id)
        : await supabase.from('health_goals').insert(row);
    if (error) throw error;
    await refreshFitness();
}

export async function setGoalProgress(id: string, currentValue: number | null): Promise<void> {
    const { error } = await supabase
        .from('health_goals')
        .update({ current_value: currentValue, updated_at: new Date().toISOString() })
        .eq('id', id);
    if (error) throw error;
    await refreshFitness();
}

export async function completeGoal(id: string): Promise<void> {
    const { error } = await supabase
        .from('health_goals')
        .update({ status: 'done', completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', id);
    if (error) throw error;
    await refreshFitness();
}

export async function deleteGoal(id: string): Promise<void> {
    const { error } = await supabase.from('health_goals').delete().eq('id', id);
    if (error) throw error;
    await refreshFitness();
}

// ---------- The household's shared goal ----------

export interface HouseholdGoal {
    id: string;
    title: string;
    description: string | null;
    targetDate: string | null;
    createdBy: string | null;
    joined: string[];
}

export async function fetchHouseholdGoal(householdId: string): Promise<HouseholdGoal | null> {
    const { data, error } = await supabase
        .from('household_goals')
        .select('id, title, description, target_date, created_by, archived_at, created_at')
        .eq('household_id', householdId)
        .is('archived_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const goal = data as Record<string, unknown>;
    const { data: members, error: memberError } = await supabase
        .from('household_goal_members')
        .select('goal_id, person_id')
        .eq('goal_id', String(goal.id));
    if (memberError) throw memberError;
    return {
        id: String(goal.id),
        title: String(goal.title ?? ''),
        description: text(goal.description),
        targetDate: text(goal.target_date),
        createdBy: text(goal.created_by),
        joined: asRows<{ person_id: string }>(members).map((row) => row.person_id),
    };
}

export function useHouseholdGoal(householdId: string, enabled = true) {
    const load = useCallback(() => fetchHouseholdGoal(householdId), [householdId]);
    const query = useAsyncData(['fitness', 'household-goal', householdId], load, undefined, { enabled });
    return { goal: query.data, loading: query.loading, error: query.error };
}

export async function saveHouseholdGoal(
    householdId: string,
    input: { id?: string; title: string; description?: string | null; targetDate?: string | null },
): Promise<void> {
    const me = await fetchMyPersonId();
    const row = {
        household_id: householdId,
        title: input.title.trim().slice(0, 120),
        description: input.description?.trim().slice(0, 1000) || null,
        target_date: input.targetDate || null,
        created_by: me,
    };
    const { error } = input.id
        ? await supabase.from('household_goals').update(row).eq('id', input.id)
        : await supabase.from('household_goals').insert(row);
    if (error) throw error;
    await refreshFitness();
}

export async function archiveHouseholdGoal(id: string): Promise<void> {
    const { error } = await supabase
        .from('household_goals')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', id);
    if (error) throw error;
    await refreshFitness();
}

export async function joinHouseholdGoal(goalId: string): Promise<void> {
    const me = await fetchMyPersonId();
    const { error } = await supabase.from('household_goal_members').insert({ goal_id: goalId, person_id: me });
    if (error && error.code !== '23505') throw error;
    await refreshFitness();
}

export async function leaveHouseholdGoal(goalId: string): Promise<void> {
    const me = await fetchMyPersonId();
    const { error } = await supabase
        .from('household_goal_members')
        .delete()
        .eq('goal_id', goalId)
        .eq('person_id', me);
    if (error) throw error;
    await refreshFitness();
}

/** The Host's view: counts, never titles. */
export interface HouseholdSummary {
    people: number;
    with_goals: number;
    sessions_this_week: number;
    household_goals: number;
}

export async function fetchHouseholdSummary(householdId: string): Promise<HouseholdSummary | null> {
    const { data, error } = await supabase.rpc('health_household_summary', { hid: householdId });
    if (error) throw error;
    return (data as HouseholdSummary | null) ?? null;
}

export function useHouseholdSummary(householdId: string, enabled: boolean) {
    const load = useCallback(() => fetchHouseholdSummary(householdId), [householdId]);
    const query = useAsyncData(['fitness', 'summary', householdId], load, undefined, { enabled });
    return { summary: query.data, loading: query.loading, error: query.error };
}

// ---------- Routines ----------

export interface RoutineItem {
    id?: string;
    dayIndex: number;
    position: number;
    exerciseId: string | null;
    exerciseName: string;
    sets: number | null;
    reps: number | null;
    restSeconds: number | null;
    minutes: number | null;
    notes: string | null;
}

export interface Routine {
    id: string;
    name: string;
    goalKind: string;
    daysPerWeek: number;
    minutes: number;
    experience: string | null;
    equipment: string[];
    source: 'gymfit' | 'manual';
    items: RoutineItem[];
}

export async function fetchRoutines(): Promise<Routine[]> {
    const me = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('workout_routines')
        .select('id, name, goal_kind, days_per_week, minutes, experience, equipment, source')
        .eq('person_id', me)
        .order('created_at', { ascending: false });
    if (error) throw error;
    const routines = asRows<Record<string, unknown>>(data);
    if (routines.length === 0) return [];
    const { data: items, error: itemError } = await supabase
        .from('workout_routine_items')
        .select('id, routine_id, day_index, position, exercise_id, exercise_name, sets, reps, rest_seconds, minutes, notes')
        .in(
            'routine_id',
            routines.map((routine) => String(routine.id)),
        )
        .order('position', { ascending: true });
    if (itemError) throw itemError;
    const byRoutine = new Map<string, RoutineItem[]>();
    for (const row of asRows<Record<string, unknown>>(items)) {
        const routineId = String(row.routine_id);
        const list = byRoutine.get(routineId) ?? [];
        list.push({
            id: String(row.id),
            dayIndex: num(row.day_index) ?? 0,
            position: num(row.position) ?? 0,
            exerciseId: text(row.exercise_id),
            exerciseName: String(row.exercise_name ?? ''),
            sets: num(row.sets),
            reps: num(row.reps),
            restSeconds: num(row.rest_seconds),
            minutes: num(row.minutes),
            notes: text(row.notes),
        });
        byRoutine.set(routineId, list);
    }
    return routines.map((row) => ({
        id: String(row.id),
        name: String(row.name ?? ''),
        goalKind: String(row.goal_kind ?? 'custom'),
        daysPerWeek: num(row.days_per_week) ?? 3,
        minutes: num(row.minutes) ?? 45,
        experience: text(row.experience),
        equipment: Array.isArray(row.equipment) ? (row.equipment as string[]) : [],
        source: (row.source ?? 'manual') as Routine['source'],
        items: byRoutine.get(String(row.id)) ?? [],
    }));
}

export function useRoutines() {
    const query = useAsyncData(['fitness', 'routines'], fetchRoutines);
    return { routines: query.data ?? [], loading: query.loading, error: query.error };
}

export async function saveRoutine(input: {
    id?: string;
    name: string;
    goalKind: string;
    daysPerWeek: number;
    minutes: number;
    experience?: string | null;
    equipment?: string[];
    source?: 'gymfit' | 'manual';
    items: RoutineItem[];
}): Promise<void> {
    const me = await fetchMyPersonId();
    const row = {
        person_id: me,
        name: input.name.trim().slice(0, 120),
        goal_kind: input.goalKind,
        days_per_week: input.daysPerWeek,
        minutes: input.minutes,
        experience: input.experience ?? null,
        equipment: input.equipment ?? [],
        source: input.source ?? 'manual',
        updated_at: new Date().toISOString(),
    };
    const { data, error } = input.id
        ? await supabase.from('workout_routines').update(row).eq('id', input.id).select('id').single()
        : await supabase.from('workout_routines').insert(row).select('id').single();
    if (error) throw error;
    const routineId = String((data as { id?: string } | null)?.id ?? input.id ?? '');
    if (!routineId) throw new Error("The routine couldn't be saved.");

    const { error: clearError } = await supabase.from('workout_routine_items').delete().eq('routine_id', routineId);
    if (clearError) throw clearError;
    if (input.items.length > 0) {
        const { error: insertError } = await supabase.from('workout_routine_items').insert(
            input.items.map((item, index) => ({
                routine_id: routineId,
                day_index: item.dayIndex,
                position: index,
                exercise_id: item.exerciseId,
                exercise_name: item.exerciseName.trim().slice(0, 160),
                sets: item.sets,
                reps: item.reps,
                rest_seconds: item.restSeconds,
                minutes: item.minutes,
                notes: item.notes?.trim().slice(0, 500) || null,
            })),
        );
        if (insertError) throw insertError;
    }
    await refreshFitness();
}

export async function deleteRoutine(id: string): Promise<void> {
    const { error } = await supabase.from('workout_routines').delete().eq('id', id);
    if (error) throw error;
    await refreshFitness();
}

// ---------- Sessions ----------

export interface SessionSet {
    id?: string;
    exerciseId: string | null;
    exerciseName: string;
    sets: number | null;
    reps: number | null;
    weightKg: number | null;
    durationSeconds: number | null;
    distanceM: number | null;
}

export interface Session {
    id: string;
    day: string;
    name: string;
    minutes: number | null;
    felt: Felt | null;
    notes: string | null;
    routineId: string | null;
    sets: SessionSet[];
    volume: number;
}

export async function fetchSessions(): Promise<Session[]> {
    const me = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('workout_sessions')
        .select('id, day, name, minutes, felt, notes, routine_id')
        .eq('person_id', me)
        .order('day', { ascending: false })
        .limit(80);
    if (error) throw error;
    const sessions = asRows<Record<string, unknown>>(data);
    if (sessions.length === 0) return [];
    const { data: sets, error: setError } = await supabase
        .from('workout_sets')
        .select('id, session_id, position, exercise_id, exercise_name, sets, reps, weight_kg, duration_seconds, distance_m')
        .in(
            'session_id',
            sessions.map((session) => String(session.id)),
        )
        .order('position', { ascending: true });
    if (setError) throw setError;
    const bySession = new Map<string, SessionSet[]>();
    for (const row of asRows<Record<string, unknown>>(sets)) {
        const sessionId = String(row.session_id);
        const list = bySession.get(sessionId) ?? [];
        list.push({
            id: String(row.id),
            exerciseId: text(row.exercise_id),
            exerciseName: String(row.exercise_name ?? ''),
            sets: num(row.sets),
            reps: num(row.reps),
            weightKg: num(row.weight_kg),
            durationSeconds: num(row.duration_seconds),
            distanceM: num(row.distance_m),
        });
        bySession.set(sessionId, list);
    }
    return sessions.map((row) => {
        const mine = bySession.get(String(row.id)) ?? [];
        return {
            id: String(row.id),
            day: String(row.day ?? ''),
            name: String(row.name ?? ''),
            minutes: num(row.minutes),
            felt: (row.felt ?? null) as Felt | null,
            notes: text(row.notes),
            routineId: text(row.routine_id),
            sets: mine,
            volume: mine.reduce((sum, set) => {
                const sets = set.sets ?? 0;
                const reps = set.reps ?? 0;
                const weight = set.weightKg ?? 0;
                return sum + sets * reps * weight;
            }, 0),
        };
    });
}

export function useSessions() {
    const query = useAsyncData(['fitness', 'sessions'], fetchSessions);
    return { sessions: query.data ?? [], loading: query.loading, error: query.error };
}

export async function saveSession(input: {
    id?: string;
    day: string;
    name: string;
    minutes: number | null;
    felt: Felt | null;
    notes: string | null;
    routineId: string | null;
    sets: SessionSet[];
}): Promise<void> {
    const me = await fetchMyPersonId();
    const row = {
        person_id: me,
        day: input.day,
        name: input.name.trim().slice(0, 120),
        minutes: input.minutes,
        felt: input.felt,
        notes: input.notes?.trim().slice(0, 2000) || null,
        routine_id: input.routineId,
    };
    const { data, error } = input.id
        ? await supabase.from('workout_sessions').update(row).eq('id', input.id).select('id').single()
        : await supabase.from('workout_sessions').insert(row).select('id').single();
    if (error) throw error;
    const sessionId = String((data as { id?: string } | null)?.id ?? input.id ?? '');
    if (!sessionId) throw new Error("The workout couldn't be saved.");

    await supabase.from('workout_sets').delete().eq('session_id', sessionId);
    const rows = input.sets.filter((set) => set.exerciseName.trim());
    if (rows.length > 0) {
        const { error: insertError } = await supabase.from('workout_sets').insert(
            rows.map((set, index) => ({
                session_id: sessionId,
                position: index,
                exercise_id: set.exerciseId,
                exercise_name: set.exerciseName.trim().slice(0, 160),
                sets: set.sets,
                reps: set.reps,
                weight_kg: set.weightKg,
                duration_seconds: set.durationSeconds,
                distance_m: set.distanceM,
            })),
        );
        if (insertError) throw insertError;
    }
    await refreshFitness();
}

export async function deleteSession(id: string): Promise<void> {
    const { error } = await supabase.from('workout_sessions').delete().eq('id', id);
    if (error) throw error;
    await refreshFitness();
}

// ---------- Measurements (health_measurements, phase 78) ----------

export interface Measurement {
    id: string;
    day: string;
    weightKg: number | null;
    waistCm: number | null;
    bodyFatPct: number | null;
    restingHr: number | null;
    notes: string | null;
}

export async function fetchMeasurements(): Promise<Measurement[]> {
    const me = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('health_measurements')
        .select('id, day, weight_kg, waist_cm, body_fat_pct, resting_hr, notes')
        .eq('person_id', me)
        .order('day', { ascending: false })
        .limit(120);
    if (error) throw error;
    return asRows<Record<string, unknown>>(data).map((row) => ({
        id: String(row.id),
        day: String(row.day ?? ''),
        weightKg: num(row.weight_kg),
        waistCm: num(row.waist_cm),
        bodyFatPct: num(row.body_fat_pct),
        restingHr: num(row.resting_hr),
        notes: text(row.notes),
    }));
}

export function useMeasurements() {
    const query = useAsyncData(['fitness', 'measurements'], fetchMeasurements);
    return { measurements: query.data ?? [], loading: query.loading, error: query.error };
}

export async function saveMeasurement(input: {
    day: string;
    weightKg: number | null;
    waistCm: number | null;
    bodyFatPct: number | null;
    restingHr: number | null;
    notes: string | null;
}): Promise<void> {
    const me = await fetchMyPersonId();
    const { error } = await supabase.from('health_measurements').upsert(
        {
            person_id: me,
            day: input.day,
            weight_kg: input.weightKg,
            waist_cm: input.waistCm,
            body_fat_pct: input.bodyFatPct,
            resting_hr: input.restingHr,
            notes: input.notes?.trim().slice(0, 1000) || null,
        } as never,
        { onConflict: 'person_id,day' },
    );
    if (error) throw error;
    await refreshFitness();
}

export async function deleteMeasurement(id: string): Promise<void> {
    const { error } = await supabase.from('health_measurements').delete().eq('id', id);
    if (error) throw error;
    await refreshFitness();
}

/** One prefix for goals, routines, sessions, measurements and the summary. */
export async function refreshFitness(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: ['fitness'] });
}
