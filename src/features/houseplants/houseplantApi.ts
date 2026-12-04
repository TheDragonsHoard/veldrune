import { useCallback } from 'react';
import { queryClient } from '../../lib/queryClient';
import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { listHouseholdMembers } from '../members/memberApi';
import type { TaxonRankName } from '../garden/taxonomy/plantTaxa';
import type { CareKind, Light, RoutineDraft } from './houseplantCare';
import type { CareRoutine } from './houseplantMath';

/*
  Houseplants (houseplants_phase51.sql). Every member reads and changes the
  household's plants and their routines through row-level security; care is
  logged and undone through functions, which move the due dates. The overview's
  plant care and the Houseplants tab share ['houseplants', id].
*/

export interface Houseplant {
    id: string;
    nickname: string | null;
    scientific_name: string;
    authorship: string | null;
    rank: string | null;
    common_name: string | null;
    cultivar: string | null;
    inat_id: number | null;
    gbif_key: number | null;
    classification: TaxonRankName[];
    care_key: string | null;
    room: string | null;
    light_spot: Light | null;
    pot: string | null;
    acquired_on: string | null;
    photo_url: string | null;
    photo_credit: string | null;
    notes: string | null;
    status: 'growing' | 'gone';
    /** One of the household's own photos (plant_photos_phase53), shown in place of photo_url. */
    cover_photo_id: string | null;
    created_at: string;
}

/** One of the household's own photos of a plant (plantPhotosApi.ts uploads and changes them). */
export interface PlantPhoto {
    id: string;
    plant_id: string;
    storage_path: string;
    taken_on: string;
    caption: string | null;
    created_by: string | null;
    created_at: string;
}

export interface CareLogEntry {
    id: string;
    plant_id: string;
    care_id: string | null;
    kind: string;
    done_on: string;
    done_by: string | null;
    note: string | null;
    created_at: string;
}

const PLANT_COLUMNS =
    'id, nickname, scientific_name, authorship, rank, common_name, cultivar, inat_id, gbif_key, classification, care_key, room, light_spot, pot, acquired_on, photo_url, photo_credit, notes, status, cover_photo_id, created_at';
const CARE_COLUMNS = 'id, plant_id, kind, label, every_days, winter_slower, next_due, assigned_to, notes, active';

const LOG_COLUMNS = 'id, plant_id, care_id, kind, done_on, done_by, note, created_at';
const PHOTO_COLUMNS = 'id, plant_id, storage_path, taken_on, caption, created_by, created_at';

// One request for plants, their routines, their latest history and their photos (the overview loads it on
// every visit). The log also points at routines, and plants at their cover photo, so each embed names its
// foreign key to the plant.
async function fetchHouseplants(householdId: string) {
    const { data, error } = await supabase
        .from('houseplants')
        .select(`${PLANT_COLUMNS}, houseplant_care!houseplant_care_plant_id_fkey(${CARE_COLUMNS}), houseplant_log!houseplant_log_plant_id_fkey(${LOG_COLUMNS}), houseplant_photos!houseplant_photos_plant_id_fkey(${PHOTO_COLUMNS})`)
        .eq('household_id', householdId)
        .order('created_at')
        .order('created_at', { referencedTable: 'houseplant_log', ascending: false })
        .limit(100, { referencedTable: 'houseplant_log' });
    if (error) throw error;
    const rows = (data ?? []) as unknown as (Houseplant & { houseplant_care: CareRoutine[]; houseplant_log: CareLogEntry[]; houseplant_photos: PlantPhoto[] })[];
    return {
        plants: rows.map((r) => {
            const plant: Partial<typeof r> = { ...r };
            delete plant.houseplant_care;
            delete plant.houseplant_log;
            delete plant.houseplant_photos;
            return plant as Houseplant;
        }),
        care: rows.flatMap((r) => r.houseplant_care ?? []).sort((a, b) => a.next_due.localeCompare(b.next_due)),
        log: rows.flatMap((r) => r.houseplant_log ?? []).sort((a, b) => b.created_at.localeCompare(a.created_at)),
        photos: rows.flatMap((r) => r.houseplant_photos ?? []).sort(byTakenOn),
    };
}

const NO_PLANTS: Houseplant[] = [];
const NO_CARE: CareRoutine[] = [];
const NO_LOG: CareLogEntry[] = [];
const NO_PHOTOS: PlantPhoto[] = [];

/** Storage paths of each plant's cover photo, by plant id. */
export function coverPaths(plants: Houseplant[], photos: PlantPhoto[]): Map<string, string> {
    const byId = new Map(photos.map((p) => [p.id, p.storage_path]));
    const out = new Map<string, string>();
    for (const plant of plants) {
        const path = plant.cover_photo_id ? byId.get(plant.cover_photo_id) : undefined;
        if (path) out.set(plant.id, path);
    }
    return out;
}

/** Newest first: by the day it was taken, then when it was added. */
export function byTakenOn(a: PlantPhoto, b: PlantPhoto): number {
    return b.taken_on.localeCompare(a.taken_on) || b.created_at.localeCompare(a.created_at);
}

export function useHouseplants(householdId: string) {
    const load = useCallback(() => fetchHouseplants(householdId), [householdId]);
    const q = useAsyncData(['houseplants', householdId], load);
    return { plants: q.data?.plants ?? NO_PLANTS, care: q.data?.care ?? NO_CARE, log: q.data?.log ?? NO_LOG, photos: q.data?.photos ?? NO_PHOTOS, loading: q.loading, error: q.error };
}

export function refreshHouseplants(householdId: string): Promise<void> {
    return queryClient.invalidateQueries({ queryKey: ['houseplants', householdId] });
}

export interface NewHouseplant {
    nickname: string;
    scientificName: string;
    authorship: string | null;
    rank: string | null;
    commonName: string | null;
    cultivar: string;
    inatId: number | null;
    gbifKey: number | null;
    classification: TaxonRankName[];
    careKey: string | null;
    room: string;
    lightSpot: Light | null;
    pot: string;
    acquiredOn: string | null;
    photoUrl: string | null;
    photoCredit: string | null;
    notes: string;
}

function blank(s: string): string | null {
    return s.trim() ? s.trim() : null;
}

/** Adds a plant and its starting routines, the first of each due on firstDue. */
export async function addHouseplant(
    householdId: string,
    input: NewHouseplant,
    routines: (RoutineDraft & { firstDue: string; assignedTo: string | null })[],
): Promise<string> {
    const me = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('houseplants')
        .insert({
            household_id: householdId,
            nickname: blank(input.nickname),
            scientific_name: input.scientificName.trim(),
            authorship: input.authorship,
            rank: input.rank,
            common_name: input.commonName,
            cultivar: blank(input.cultivar),
            inat_id: input.inatId,
            gbif_key: input.gbifKey,
            classification: input.classification as unknown as never,
            care_key: input.careKey,
            room: blank(input.room),
            light_spot: input.lightSpot,
            pot: blank(input.pot),
            acquired_on: input.acquiredOn,
            photo_url: input.photoUrl,
            photo_credit: input.photoCredit,
            notes: blank(input.notes),
            created_by: me,
        })
        .select('id')
        .single();
    if (error) throw error;
    if (routines.length) {
        const { error: careError } = await supabase.from('houseplant_care').insert(
            routines.map((r) => ({
                household_id: householdId,
                plant_id: data.id,
                kind: r.kind,
                every_days: r.everyDays,
                winter_slower: r.winterSlower,
                next_due: r.firstDue,
                assigned_to: r.assignedTo,
            })),
        );
        if (careError) throw careError;
    }
    await refreshHouseplants(householdId);
    return data.id;
}

export type PlantChanges = Partial<Pick<Houseplant, 'nickname' | 'cultivar' | 'room' | 'light_spot' | 'pot' | 'acquired_on' | 'notes' | 'status' | 'cover_photo_id'>>;

export async function updateHouseplant(householdId: string, id: string, changes: PlantChanges): Promise<void> {
    const { error } = await supabase.from('houseplants').update(changes).eq('id', id);
    if (error) throw error;
    await refreshHouseplants(householdId);
}

export async function deleteHouseplant(householdId: string, id: string): Promise<void> {
    const { error } = await supabase.from('houseplants').delete().eq('id', id);
    if (error) throw error;
    await refreshHouseplants(householdId);
}

export interface RoutineInput {
    kind: CareKind;
    label: string | null;
    everyDays: number;
    winterSlower: boolean;
    nextDue: string;
    assignedTo: string | null;
    active: boolean;
}

export async function saveRoutine(householdId: string, plantId: string, id: string | null, r: RoutineInput): Promise<void> {
    const row = {
        kind: r.kind,
        label: r.kind === 'other' ? blank(r.label ?? '') : null,
        every_days: r.everyDays,
        winter_slower: r.winterSlower,
        next_due: r.nextDue,
        assigned_to: r.assignedTo,
        active: r.active,
    };
    const { error } = id
        ? await supabase.from('houseplant_care').update(row).eq('id', id)
        : await supabase.from('houseplant_care').insert({ ...row, household_id: householdId, plant_id: plantId });
    if (error) throw error;
    await refreshHouseplants(householdId);
}

export async function deleteRoutine(householdId: string, id: string): Promise<void> {
    const { error } = await supabase.from('houseplant_care').delete().eq('id', id);
    if (error) throw error;
    await refreshHouseplants(householdId);
}

export async function logCare(householdId: string, careId: string, doneOn: string | null, note: string | null): Promise<void> {
    const { error } = await supabase.rpc('log_houseplant_care', {
        care_id_input: careId,
        done_on_input: sqlNull(doneOn),
        note_input: sqlNull(note),
    });
    if (error) throw error;
    await refreshHouseplants(householdId);
}

export async function addPlantNote(householdId: string, plantId: string, kind: string, doneOn: string, note: string): Promise<void> {
    const { error } = await supabase.rpc('add_houseplant_note', {
        plant_id_input: plantId,
        kind_input: kind,
        done_on_input: doneOn,
        note_input: sqlNull(blank(note)),
    });
    if (error) throw error;
    await refreshHouseplants(householdId);
}

export async function undoCare(householdId: string, logId: string): Promise<void> {
    const { error } = await supabase.rpc('undo_houseplant_care', { log_id_input: logId });
    if (error) throw error;
    await refreshHouseplants(householdId);
}

const NO_MEMBERS: Awaited<ReturnType<typeof listHouseholdMembers>> = [];

/** The household's people, for who looks after which routine. */
export function usePlantPeople(householdId: string) {
    const load = useCallback(() => listHouseholdMembers(householdId), [householdId]);
    return useAsyncData(['plant-people', householdId], load, undefined, { staleTime: 5 * 60_000 }).data ?? NO_MEMBERS;
}
