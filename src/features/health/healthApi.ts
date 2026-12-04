import { useCallback } from 'react';
import { queryClient } from '../../lib/queryClient';
import type { Json } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchRecipeIngredients, type RecipeIngredient } from '../kitchen/kitchenApi';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { listHouseholdMembers } from '../members/memberApi';
import type { CustomCondition, Profile } from './rules';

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
        supabase.from('person_health').select('person_id, conditions, shared, custom').in('person_id', ids),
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
            custom: (h?.custom ?? []) as unknown as CustomCondition[],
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

/** After changing someone's diet or health: every household's copy, and your own profile. */
export async function refreshAllProfiles(): Promise<void> {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['profiles'] }),
        queryClient.invalidateQueries({ queryKey: ['my-profile'] }),
    ]);
}

async function fetchMyProfile(): Promise<MemberProfile> {
    const me = await fetchMyPersonId();
    const [person, diets, health] = await Promise.all([
        supabase.from('people').select('display_name').eq('id', me).maybeSingle(),
        supabase.from('person_diets').select('diets, allergies, avoid').eq('person_id', me).maybeSingle(),
        supabase.from('person_health').select('conditions, shared, custom').eq('person_id', me).maybeSingle(),
    ]);
    for (const r of [person, diets, health]) if (r.error) throw r.error;
    return {
        personId: me,
        name: person.data?.display_name ?? '',
        isSelf: true,
        canEdit: true,
        hasLogin: true,
        diets: diets.data?.diets ?? [],
        allergies: diets.data?.allergies ?? [],
        avoid: diets.data?.avoid ?? [],
        conditions: health.data?.conditions ?? [],
        custom: (health.data?.custom ?? []) as unknown as CustomCondition[],
        healthShared: health.data?.shared ?? false,
        healthVisible: true,
    };
}

/** The signed-in person's own name, diets and health (the profile page). */
export function useMyProfile() {
    return useAsyncData(['my-profile'], fetchMyProfile);
}

/** Changes the signed-in person's name everywhere it shows. */
export async function saveMyName(name: string): Promise<void> {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean) throw new Error('Enter your name.');
    if (clean.length > 80) throw new Error('Keep your name under 80 characters.');
    const me = await fetchMyPersonId();
    const { data, error } = await supabase.from('people').update({ display_name: clean }).eq('id', me).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error("Your name couldn't be changed.");
    // Names show on nearly every page: refresh everything
    await queryClient.invalidateQueries();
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

export async function saveHealth(personId: string, input: { conditions: string[]; shared: boolean; custom: CustomCondition[] }): Promise<void> {
    const { error } = await supabase.rpc('set_person_health', {
        person_id_input: personId,
        conditions_input: input.conditions,
        shared_input: input.shared,
        custom_input: input.custom as unknown as Json,
    });
    if (error) throw error;
}
