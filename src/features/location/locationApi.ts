import { useCallback, useEffect } from 'react';
import { throwFunctionError } from '../../lib/functionError';
import { queryClient } from '../../lib/queryClient';
import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';

/*
  The household's one location (one_location_phase74, Dec 7, 2026): the ZIP
  code and search radius set in Manage.

  It is kept in garden_settings, the row that already held the ZIP and
  coordinates the garden, houseplant advice and the weather read, so there is
  no second copy of the setting. Everyone reads it through
  useHouseholdLocation (['location', id]); the Host writes it through
  set_household_location(). Changing it refreshes the stores near you and the
  forecast as well.
*/

export interface HouseholdLocation {
    zip: string;
    /** What the map service calls it: "37203, Nashville, Tennessee". */
    label: string | null;
    lat: number | null;
    lon: number | null;
    zone: string | null;
    /** How far from the ZIP's centre to look for stores. */
    radius_miles: number;
    last_frost: string | null;
    first_frost: string | null;
    frost_estimated: boolean;
}

export function locationKey(householdId: string) {
    return ['location', householdId] as const;
}

export async function fetchHouseholdLocation(householdId: string): Promise<HouseholdLocation | null> {
    const { data, error } = await supabase
        .from('garden_settings')
        .select('zip, place_label, lat, lon, zone, radius_miles, last_frost, first_frost, frost_estimated')
        .eq('household_id', householdId)
        .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
        zip: data.zip,
        label: data.place_label,
        lat: data.lat === null ? null : Number(data.lat),
        lon: data.lon === null ? null : Number(data.lon),
        zone: data.zone,
        radius_miles: Number(data.radius_miles),
        last_frost: data.last_frost,
        first_frost: data.first_frost,
        frost_estimated: data.frost_estimated,
    };
}

/** Changes arriving together (a save touching garden_settings) reload once. */
const LIVE_RELOAD_DELAY_MS = 300;

/**
 * The household's location, shared by every page that depends on it and kept
 * live: a change made on one phone reaches the shopping list, the stores and
 * the overview without a reload.
 */
export function useHouseholdLocation(householdId: string) {
    const load = useCallback(() => fetchHouseholdLocation(householdId), [householdId]);
    const { data, loading, error, refresh } = useAsyncData(locationKey(householdId), load, undefined, {
        staleTime: 5 * 60_000,
    });

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const channel = supabase
            .channel(`location:${householdId}:${crypto.randomUUID()}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'garden_settings', filter: `household_id=eq.${householdId}` },
                () => {
                    clearTimeout(timer);
                    timer = setTimeout(() => void refresh(), LIVE_RELOAD_DELAY_MS);
                },
            )
            .subscribe();
        return () => {
            clearTimeout(timer);
            void supabase.removeChannel(channel);
        };
    }, [householdId, refresh]);

    return { location: data ?? null, loading, error, refresh };
}

/** Everything that depends on where the household is, refreshed after a save. */
export async function refreshLocation(householdId: string): Promise<void> {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: locationKey(householdId) }),
        // The overview's forecast follows the household's place
        queryClient.invalidateQueries({ queryKey: ['weather-place', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['weather'] }),
        // The stores near you are cached per ZIP and radius
        queryClient.invalidateQueries({ queryKey: ['stores-near', householdId] }),
        // The garden's zone, frost dates and planting calendar read the same row
        queryClient.invalidateQueries({ queryKey: ['garden', householdId] }),
    ]);
}

export interface ZipPlace {
    zip: string;
    lat: number;
    lon: number;
    label: string | null;
    zone: string | null;
    cached: boolean;
}

/**
 * A ZIP as coordinates and a zone, from the location-lookup function. The
 * browser never asks the map service itself.
 */
export async function lookUpZip(householdId: string, zip: string): Promise<ZipPlace> {
    const { data, error } = await supabase.functions.invoke<ZipPlace>('location-lookup', {
        body: { householdId, zip },
    });
    if (error) return throwFunctionError(error);
    if (!data) throw new Error("The ZIP code couldn't be looked up. Try again.");
    return data;
}

export interface LocationInput {
    zip: string;
    radiusMiles: number;
    lat: number;
    lon: number;
    label: string | null;
    zone: string | null;
    /** MM-DD, when this save brought new ones. */
    lastFrost: string | null;
    firstFrost: string | null;
    estimated: boolean;
}

export async function saveHouseholdLocation(householdId: string, input: LocationInput): Promise<void> {
    const { error } = await supabase.rpc('set_household_location', {
        household_id_input: householdId,
        zip_input: input.zip,
        radius_input: input.radiusMiles,
        lat_input: input.lat,
        lon_input: input.lon,
        label_input: sqlNull(input.label),
        zone_input: sqlNull(input.zone),
        last_frost_input: sqlNull(input.lastFrost),
        first_frost_input: sqlNull(input.firstFrost),
        estimated_input: input.estimated,
    });
    if (error) throw error;
}
