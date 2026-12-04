import { useCallback } from 'react';
import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchRecipeIngredients, type RecipeIngredient } from '../kitchen/kitchenApi';
import { listHouseholdMembers } from '../members/memberApi';
import type { Profile } from './rules';

/** One household member's profile as the viewer may see it (diet_health_phase41.sql). */
export interface MemberProfile extends Profile {
    isSelf: boolean;
    canEdit: boolean;
    hasLogin: boolean;
    /** Whether their health conditions are shared with the household (when visible). */
    healthShared: boolean;
    /** False when the viewer can't see their conditions at all (private). */
    healthVisible: boolean;
}

export async function fetchProfiles(householdId: string): Promise<MemberProfile[]> {
    const members = await listHouseholdMembers(householdId);
    const ids = members.map((m) => m.person_id);
    if (ids.length === 0) return [];
    const [diets, health, editable] = await Promise.all([
        supabase.from('person_diets').select('person_id, diets, allergies, avoid').in('person_id', ids),
        // Row-level security returns only conditions the viewer may see
        supabase.from('person_health').select('person_id, conditions, shared').in('person_id', ids),
        supabase.rpc('editable_profiles', { household_id_input: householdId }),
    ]);
    for (const r of [diets, health, editable]) if (r.error) throw r.error;
    return members.map((m) => {
        const d = diets.data?.find((x) => x.person_id === m.person_id);
        const h = health.data?.find((x) => x.person_id === m.person_id);
        const e = editable.data?.find((x) => x.person_id === m.person_id);
        return {
            personId: m.person_id,
            name: m.display_name,
            isSelf: m.is_self,
            canEdit: e?.can_edit ?? m.is_self,
            hasLogin: e?.has_login ?? true,
            diets: d?.diets ?? [],
            allergies: d?.allergies ?? [],
            avoid: d?.avoid ?? [],
            conditions: h?.conditions ?? [],
            healthShared: h?.shared ?? false,
            healthVisible: !!h || m.is_self || (e?.can_edit ?? false),
        };
    });
}

const NO_PROFILES: MemberProfile[] = [];

/** Everyone's diets, and the health conditions the viewer may see. */
export function useProfiles(householdId: string) {
    const load = useCallback(() => fetchProfiles(householdId), [householdId]);
    const query = useAsyncData(['profiles', householdId], load, undefined, { staleTime: 5 * 60_000 });
    return { profiles: query.data ?? NO_PROFILES, loading: query.loading, error: query.error };
}

const NO_INGREDIENTS = new Map<string, RecipeIngredient[]>();

/**
 * The ingredients of a few recipes (the week's planned meals), grouped by
 * recipe, for flagging them. Skipped when nobody has needs recorded.
 */
export function useIngredientsOf(recipeIds: string[], enabled: boolean, staleTime = 0) {
    const ids = [...new Set(recipeIds)].sort();
    const key = ids.join(',');
    const load = useCallback(async () => {
        const rows = await fetchRecipeIngredients(key ? key.split(',') : []);
        const map = new Map<string, RecipeIngredient[]>();
        for (const r of rows) map.set(r.recipe_id, [...(map.get(r.recipe_id) ?? []), r]);
        return map;
    }, [key]);
    const query = useAsyncData(['recipe-ingredients', key], load, undefined, { enabled: enabled && ids.length > 0, staleTime });
    return query.data ?? NO_INGREDIENTS;
}

export function refreshProfiles(householdId: string): Promise<void> {
    return queryClient.invalidateQueries({ queryKey: ['profiles', householdId] });
}

export async function saveDiet(personId: string, input: { diets: string[]; allergies: string[]; avoid: string[] }): Promise<void> {
    const { error } = await supabase.rpc('set_person_diet', {
        person_id_input: personId,
        diets_input: input.diets,
        allergies_input: input.allergies,
        avoid_input: input.avoid,
    });
    if (error) throw error;
}

export async function saveHealth(personId: string, input: { conditions: string[]; shared: boolean }): Promise<void> {
    const { error } = await supabase.rpc('set_person_health', {
        person_id_input: personId,
        conditions_input: input.conditions,
        shared_input: input.shared,
    });
    if (error) throw error;
}
