import { useCallback } from 'react';
import { queryClient } from '../../lib/queryClient';
import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import type { ForecastPeriod, PlantingMethod } from './guide';

/** Where the garden is (garden_phase39.sql). Frost dates are MM-DD. */
export interface GardenSettings {
    zip: string;
    zone: string | null;
    lat: number | null;
    lon: number | null;
    last_frost: string | null;
    first_frost: string | null;
    frost_estimated: boolean;
}

export interface GardenBed {
    id: string;
    name: string;
    notes: string | null;
}

export type PlantingStatus = 'growing' | 'harvested' | 'removed';

export interface Planting {
    id: string;
    bed_id: string | null;
    crop_key: string;
    variety: string | null;
    method: PlantingMethod;
    planted_on: string;
    quantity: string | null;
    harvest_from: string | null;
    harvest_to: string | null;
    status: PlantingStatus;
    harvested_on: string | null;
    notes: string | null;
}

export interface GardenData {
    settings: GardenSettings | null;
    crops: string[];
    beds: GardenBed[];
    plantings: Planting[];
}

export async function fetchGarden(householdId: string): Promise<GardenData> {
    const [settings, crops, beds, plantings] = await Promise.all([
        supabase
            .from('garden_settings')
            .select('zip, zone, lat, lon, last_frost, first_frost, frost_estimated')
            .eq('household_id', householdId)
            .maybeSingle(),
        supabase.from('garden_crops').select('crop_key').eq('household_id', householdId),
        supabase.from('garden_beds').select('id, name, notes').eq('household_id', householdId).order('created_at'),
        supabase
            .from('garden_plantings')
            .select('id, bed_id, crop_key, variety, method, planted_on, quantity, harvest_from, harvest_to, status, harvested_on, notes')
            .eq('household_id', householdId)
            .neq('status', 'removed')
            .order('planted_on', { ascending: false }),
    ]);
    for (const r of [settings, crops, beds, plantings]) if (r.error) throw r.error;
    return {
        settings: settings.data
            ? { ...settings.data, lat: settings.data.lat === null ? null : Number(settings.data.lat), lon: settings.data.lon === null ? null : Number(settings.data.lon) }
            : null,
        crops: (crops.data ?? []).map((c) => c.crop_key),
        beds: beds.data ?? [],
        plantings: (plantings.data ?? []) as Planting[],
    };
}

export function useGarden(householdId: string) {
    const load = useCallback(() => fetchGarden(householdId), [householdId]);
    return useAsyncData(['garden', householdId], load);
}

export function refreshGarden(householdId: string): Promise<void> {
    return queryClient.invalidateQueries({ queryKey: ['garden', householdId] });
}

// ---------- Where the garden is ----------

export interface ZoneLookup {
    zone: string;
    lat: number;
    lon: number;
}

/**
 * The USDA hardiness zone and coordinates for a ZIP code, from phzmapi.org
 * (free, no key, built from the USDA's zone map). Only the ZIP is sent.
 */
export async function lookUpZone(zip: string): Promise<ZoneLookup> {
    const response = await fetch(`https://phzmapi.org/${zip}.json`, { signal: AbortSignal.timeout(10_000) });
    if (response.status === 404) throw new Error("That ZIP code isn't in the USDA zone map.");
    if (!response.ok) throw new Error("The zone map couldn't be reached. Try again in a moment.");
    const data = (await response.json()) as { zone?: string; coordinates?: { lat?: string; lon?: string } };
    const lat = Number(data.coordinates?.lat);
    const lon = Number(data.coordinates?.lon);
    if (!data.zone || !Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("The zone map had no answer for that ZIP code.");
    return { zone: data.zone, lat, lon };
}

export async function saveGardenLocation(
    householdId: string,
    input: { zip: string; zone: string; lat: number; lon: number; lastFrost: string | null; firstFrost: string | null; estimated: boolean },
): Promise<void> {
    const { error } = await supabase.rpc('set_garden_location', {
        household_id_input: householdId,
        zip_input: input.zip,
        zone_input: input.zone,
        lat_input: input.lat,
        lon_input: input.lon,
        last_frost_input: sqlNull(input.lastFrost),
        first_frost_input: sqlNull(input.firstFrost),
        estimated_input: input.estimated,
    });
    if (error) throw error;
}

// ---------- Crops, beds and plantings ----------

export async function addCrop(householdId: string, cropKey: string): Promise<void> {
    const addedBy = await fetchMyPersonId();
    const { error } = await supabase.from('garden_crops').insert({ household_id: householdId, crop_key: cropKey, added_by: addedBy });
    if (error && error.code !== '23505') throw error;
}

export async function removeCrop(householdId: string, cropKey: string): Promise<void> {
    const { error } = await supabase.from('garden_crops').delete().eq('household_id', householdId).eq('crop_key', cropKey);
    if (error) throw error;
}

export async function saveBed(householdId: string, name: string, bedId?: string): Promise<void> {
    const { error } = bedId
        ? await supabase.from('garden_beds').update({ name: name.trim() }).eq('id', bedId)
        : await supabase.from('garden_beds').insert({ household_id: householdId, name: name.trim() });
    if (error) throw error;
}

export async function deleteBed(bedId: string): Promise<void> {
    const { error } = await supabase.from('garden_beds').delete().eq('id', bedId);
    if (error) throw error;
}

export interface PlantingInput {
    bedId: string | null;
    cropKey: string;
    variety: string | null;
    method: PlantingMethod;
    plantedOn: string;
    quantity: string | null;
    harvestFrom: string;
    harvestTo: string;
    notes: string | null;
}

export async function addPlanting(householdId: string, input: PlantingInput): Promise<void> {
    const createdBy = await fetchMyPersonId();
    const { error } = await supabase.from('garden_plantings').insert({
        household_id: householdId,
        bed_id: input.bedId,
        crop_key: input.cropKey,
        variety: input.variety?.trim() || null,
        method: input.method,
        planted_on: input.plantedOn,
        quantity: input.quantity?.trim() || null,
        harvest_from: input.harvestFrom,
        harvest_to: input.harvestTo,
        notes: input.notes?.trim() || null,
        created_by: createdBy,
    });
    if (error) throw error;
}

export async function setPlantingStatus(plantingId: string, status: PlantingStatus, on: string | null): Promise<void> {
    const { error } = await supabase
        .from('garden_plantings')
        .update({ status, harvested_on: status === 'harvested' ? on : null })
        .eq('id', plantingId);
    if (error) throw error;
}

export async function deletePlanting(plantingId: string): Promise<void> {
    const { error } = await supabase.from('garden_plantings').delete().eq('id', plantingId);
    if (error) throw error;
}

// ---------- The forecast ----------

/**
 * The next week of the National Weather Service forecast for the garden (free,
 * no key; the browser can ask it directly). Only the coordinates are sent.
 */
async function fetchForecast(lat: number, lon: number): Promise<ForecastPeriod[]> {
    const point = await fetch(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`, { signal: AbortSignal.timeout(10_000) });
    if (!point.ok) throw new Error("The Weather Service couldn't be reached.");
    const url = ((await point.json()) as { properties?: { forecast?: string } }).properties?.forecast;
    if (!url) return [];
    const forecast = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!forecast.ok) throw new Error("The forecast isn't available right now.");
    return ((await forecast.json()) as { properties?: { periods?: ForecastPeriod[] } }).properties?.periods ?? [];
}

const NO_PERIODS: ForecastPeriod[] = [];

export function useForecast(lat: number | null, lon: number | null) {
    const load = useCallback(() => (lat === null || lon === null ? Promise.resolve(NO_PERIODS) : fetchForecast(lat, lon)), [lat, lon]);
    // The Weather Service updates hourly; no need to ask more often
    const query = useAsyncData(['garden-forecast', lat, lon], load, undefined, { staleTime: 60 * 60_000, refetchOnWindowFocus: false });
    return { periods: query.data ?? NO_PERIODS, loading: query.loading, error: query.error };
}
