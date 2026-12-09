import { useCallback } from 'react';
import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';

/**
 * One person's fitness and nutrition settings (health_foundation_phase78).
 *
 * Row-level security means this only ever returns the signed-in person's own
 * row, so the app never has to name anyone: no caregiver, manager or Host can
 * read it. Targets and the sharing switch are here; the safety switch is the
 * single boolean in safety.ts.
 */

export type UnitSystem = 'imperial' | 'metric';

export interface HealthTargets {
    calories: number | null;
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
    fiberG: number | null;
    sodiumMg: number | null;
    waterMl: number | null;
}

export interface HealthSettings {
    personId: string;
    unitSystem: UnitSystem;
    /** The person chose to let the household's Host see their goals. */
    shareGoals: boolean;
    /** The person asked not to see calorie or weight targets. */
    targetsHidden: boolean;
    disclaimerAckAt: string | null;
    targets: HealthTargets;
    targetsSource: 'manual' | 'suggested';
}

const NO_TARGETS: HealthTargets = {
    calories: null,
    proteinG: null,
    carbsG: null,
    fatG: null,
    fiberG: null,
    sodiumMg: null,
    waterMl: null,
};

function num(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readRow(personId: string, row: Record<string, unknown> | null): HealthSettings {
    return {
        personId,
        unitSystem: row?.unit_system === 'metric' ? 'metric' : 'imperial',
        shareGoals: row?.share_goals === true,
        targetsHidden: row?.targets_hidden === true,
        disclaimerAckAt: typeof row?.disclaimer_ack_at === 'string' ? row.disclaimer_ack_at : null,
        targets: {
            calories: num(row?.target_calories),
            proteinG: num(row?.target_protein_g),
            carbsG: num(row?.target_carbs_g),
            fatG: num(row?.target_fat_g),
            fiberG: num(row?.target_fiber_g),
            sodiumMg: num(row?.target_sodium_mg),
            waterMl: num(row?.target_water_ml),
        },
        targetsSource: row?.targets_source === 'suggested' ? 'suggested' : 'manual',
    };
}

/** The signed-in person's settings, or the defaults when they've never saved any. */
export async function fetchHealthSettings(): Promise<HealthSettings> {
    const me = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('health_settings')
        .select(
            'person_id, unit_system, share_goals, targets_hidden, disclaimer_ack_at, target_calories, target_protein_g, target_carbs_g, target_fat_g, target_fiber_g, target_sodium_mg, target_water_ml, targets_source',
        )
        .eq('person_id', me)
        .maybeSingle();
    if (error) throw error;
    return readRow(me, data as Record<string, unknown> | null);
}

/** Settings load under one key, so every section shares one copy. */
export function useHealthSettings() {
    const load = useCallback(() => fetchHealthSettings(), []);
    const query = useAsyncData(['health-settings'], load, undefined, { staleTime: 5 * 60_000 });
    return {
        settings: query.data,
        loading: query.loading,
        error: query.error,
        refresh: query.refresh,
    };
}

/**
 * Saves only the columns given: PostgREST sets what the object names and
 * leaves the rest alone, so a switch never clears a target.
 */
export async function saveHealthSettings(
    input: Partial<Pick<HealthSettings, 'shareGoals' | 'targetsHidden' | 'unitSystem' | 'targetsSource'>> & {
        targets?: Partial<HealthTargets>;
    },
): Promise<void> {
    const me = await fetchMyPersonId();
    const row: Record<string, unknown> = { person_id: me, updated_at: new Date().toISOString() };
    if (input.shareGoals !== undefined) row.share_goals = input.shareGoals;
    if (input.targetsHidden !== undefined) row.targets_hidden = input.targetsHidden;
    if (input.unitSystem !== undefined) row.unit_system = input.unitSystem;
    if (input.targetsSource !== undefined) row.targets_source = input.targetsSource;
    const t = input.targets ?? {};
    if (t.calories !== undefined) row.target_calories = t.calories;
    if (t.proteinG !== undefined) row.target_protein_g = t.proteinG;
    if (t.carbsG !== undefined) row.target_carbs_g = t.carbsG;
    if (t.fatG !== undefined) row.target_fat_g = t.fatG;
    if (t.fiberG !== undefined) row.target_fiber_g = t.fiberG;
    if (t.sodiumMg !== undefined) row.target_sodium_mg = t.sodiumMg;
    if (t.waterMl !== undefined) row.target_water_ml = t.waterMl;

    const { error } = await supabase
        .from('health_settings')
        .upsert(row as never, { onConflict: 'person_id' });
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: ['health-settings'] });
}

/** The person read the first-use notice; it stays findable at the foot of the page. */
export async function acknowledgeHealthNotice(): Promise<void> {
    const me = await fetchMyPersonId();
    const { error } = await supabase
        .from('health_settings')
        .upsert(
            { person_id: me, disclaimer_ack_at: new Date().toISOString(), updated_at: new Date().toISOString() } as never,
            { onConflict: 'person_id' },
        );
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: ['health-settings'] });
}

/** The offer the food log makes when a target has not been set. */
export const NO_TARGETS_YET = NO_TARGETS;
