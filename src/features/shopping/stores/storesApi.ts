import { throwFunctionError } from '../../../lib/functionError';
import { queryClient } from '../../../lib/queryClient';
import { sqlNull } from '../../../lib/sql';
import { supabase } from '../../../lib/supabase';
import type { BranchRow, DirectoryOrigin, DirectoryPlace, KrogerBranch, StoreRow } from './storeMath';

/*
  The household's stores and the branches it shops (store_picker_phase73).
  Every page reads them through useHouseholdStores (['stores', id]), so a
  change made anywhere shows everywhere: the list's store choices, the pantry,
  the kitchen, the overview, the deals and the picker itself.
*/

export interface HouseholdStores {
    stores: StoreRow[];
    branches: BranchRow[];
}

export function storesKey(householdId: string) {
    return ['stores', householdId] as const;
}

export async function fetchHouseholdStores(householdId: string): Promise<HouseholdStores> {
    const [stores, branches] = await Promise.all([
        supabase.from('stores').select('id, name, created_by, following').eq('household_id', householdId).order('name'),
        supabase
            .from('store_branches')
            .select('id, store_id, source, source_id, name, address, city, state, postal_code, lat, lon, opening_hours, is_current, created_at')
            .eq('household_id', householdId)
            .order('created_at'),
    ]);
    if (stores.error) throw stores.error;
    if (branches.error) throw branches.error;
    return { stores: (stores.data ?? []) as StoreRow[], branches: (branches.data ?? []) as BranchRow[] };
}

/** After a change: every page's copy of the stores, and the deals priced at them. */
export async function refreshStores(householdId: string): Promise<void> {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: storesKey(householdId) }),
        queryClient.invalidateQueries({ queryKey: ['deals', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['weekly-ad', householdId] }),
    ]);
}

/** Follow a store by name (adding it if it's new). Returns its id. */
export async function followStore(householdId: string, name: string): Promise<string> {
    const { data, error } = await supabase.rpc('follow_store', { household_id_input: householdId, name_input: name });
    if (error) throw error;
    return data as string;
}

/** Stop following: its branches go, the store stays on old items, prices and receipts. */
export async function unfollowStore(storeId: string): Promise<void> {
    const { error } = await supabase.rpc('unfollow_store', { store_id_input: storeId });
    if (error) throw error;
}

export interface BranchInput {
    source: BranchRow['source'];
    sourceId: string | null;
    name: string;
    address: string | null;
    city: string | null;
    state: string | null;
    postal: string | null;
    lat: number | null;
    lon: number | null;
    /** The map's opening hours, when it lists them. */
    hours?: string | null;
}

export async function addStoreBranch(storeId: string, branch: BranchInput): Promise<string> {
    const { data, error } = await supabase.rpc('add_store_branch', {
        store_id_input: storeId,
        source_input: branch.source,
        source_id_input: sqlNull(branch.sourceId),
        name_input: branch.name,
        address_input: sqlNull(branch.address),
        city_input: sqlNull(branch.city),
        state_input: sqlNull(branch.state),
        postal_code_input: sqlNull(branch.postal),
        lat_input: sqlNull(branch.lat),
        lon_input: sqlNull(branch.lon),
        hours_input: branch.hours ?? undefined,
    });
    if (error) throw error;
    return data as string;
}

export async function removeStoreBranch(branchId: string): Promise<void> {
    const { error } = await supabase.rpc('remove_store_branch', { branch_id_input: branchId });
    if (error) throw error;
}

/** Where the household is shopping now: one tap, shared by everyone in it. */
export async function setCurrentBranch(branchId: string): Promise<void> {
    const { error } = await supabase.rpc('set_current_branch', { branch_id_input: branchId });
    if (error) throw error;
}

/** Calls onChange when anyone in the household changes its stores or branches. */
export function subscribeToStoreChanges(householdId: string, onChange: () => void): () => void {
    let channel = supabase.channel(`stores:${householdId}:${crypto.randomUUID()}`);
    for (const table of ['stores', 'store_branches'] as const) {
        channel = channel
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter: `household_id=eq.${householdId}` }, onChange)
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter: `household_id=eq.${householdId}` }, onChange)
            // Deletes can't be filtered by Realtime; a reload is cheap
            .on('postgres_changes', { event: 'DELETE', schema: 'public', table }, onChange);
    }
    channel.subscribe();
    return () => {
        void supabase.removeChannel(channel);
    };
}

// ---------- Finding stores: the store-directory and find-deals functions ----------

export type NearFrom = 'flyers' | 'garden' | 'typed';

export interface StoresNear {
    origin: DirectoryOrigin | null;
    from?: NearFrom;
    places: DirectoryPlace[];
    /** Which store provider answered (data_sources.key), e.g. 'osm'. */
    source?: string;
    /**
     * The credits this answer must show, from the sources that produced it: the
     * store provider's and the geocoder's. Computed by the function, so a new
     * provider needs no change here or on the page.
     */
    credits?: { text: string; url: string }[];
    /** The household's search radius, in miles. */
    radius?: number;
    /** Why there is no answer: no ZIP saved, or the place wasn't found. */
    reason?: 'no_zip' | 'not_found' | 'no_source';
    /** The plain-language reason the place wasn't found. */
    error?: string;
    fetchedAt?: string;
    cached?: boolean;
    /** An older answer, kept because the map can't answer right now. */
    stale?: boolean;
    /**
     * Why that older answer is served: a source resting after a refusal, a look
     * that failed, or no map source in use at all. The page words its note from
     * this, since "the map is busy" would be wrong for the last one.
     */
    staleReason?: 'no_source' | 'resting' | 'failed';
}

/** The shops near the household's ZIP, or near what was typed. */
export async function fetchStoresNear(householdId: string, near: string | null): Promise<StoresNear> {
    const { data, error } = await supabase.functions.invoke<StoresNear>('store-directory', {
        body: near ? { householdId, near } : { householdId },
    });
    if (error) return throwFunctionError(error);
    return data ?? { origin: null, places: [] };
}

/** Kroger's own branches near a point (or ZIP), with the ids its prices need. */
export async function fetchKrogerBranches(near: { lat: number; lon: number } | { zip: string }): Promise<KrogerBranch[]> {
    const { data, error } = await supabase.functions.invoke<{ stores: KrogerBranch[] }>('find-deals', {
        body: { action: 'locations', ...near },
    });
    if (error) return throwFunctionError(error);
    return data?.stores ?? [];
}
