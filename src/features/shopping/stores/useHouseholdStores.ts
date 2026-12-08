import { useCallback, useEffect, useMemo } from 'react';
import { useAsyncData } from '../../../lib/useAsyncData';
import { currentBranchOf, type BranchRow, type StoreRow } from './storeMath';
import { fetchHouseholdStores, storesKey, subscribeToStoreChanges } from './storesApi';

const NO_STORES: StoreRow[] = [];
const NO_BRANCHES: BranchRow[] = [];

/** Changes arriving together (a store and its branch) reload once. */
const LIVE_RELOAD_DELAY_MS = 300;

/**
 * The household's stores and branches: one cached copy (['stores', id]) for
 * every page that shows or chooses a store, kept live, so choosing a store on
 * Our stores updates the list, the pantry, the kitchen and the deals at once.
 *
 * - `stores` is every store the household has had, so old list items,
 *   prices and receipts can still name theirs.
 * - `following` is the stores it shops now: what store choices offer.
 */
export function useHouseholdStores(householdId: string) {
    const load = useCallback(() => fetchHouseholdStores(householdId), [householdId]);
    const { data, loading, error, refresh } = useAsyncData(storesKey(householdId), load);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const unsubscribe = subscribeToStoreChanges(householdId, () => {
            clearTimeout(timer);
            timer = setTimeout(() => void refresh(), LIVE_RELOAD_DELAY_MS);
        });
        return () => {
            clearTimeout(timer);
            unsubscribe();
        };
    }, [householdId, refresh]);

    const stores = data?.stores ?? NO_STORES;
    const branches = data?.branches ?? NO_BRANCHES;

    const following = useMemo(() => stores.filter((s) => s.following), [stores]);
    const branchesByStore = useMemo(() => {
        const map = new Map<string, BranchRow[]>();
        for (const branch of branches) {
            const list = map.get(branch.store_id) ?? [];
            list.push(branch);
            map.set(branch.store_id, list);
        }
        return map;
    }, [branches]);

    // The branch the household shops at now, whichever member chose it
    const currentBranch = useMemo(() => currentBranchOf(branches), [branches]);

    return { stores, following, branches, branchesByStore, currentBranch, loading, error, refresh };
}
