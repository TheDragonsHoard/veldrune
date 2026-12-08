import { useCallback, useEffect, useRef, useState } from 'react';
import { CloseIcon } from '../../../components/icons';
import { Alert, Page, Spinner, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { useDealSources } from '../deals/dealsApi';
import { ManualStoreForm } from './ManualStoreForm';
import { StoreFinder } from './StoreFinder';
import { branchLabel, isKroger, MAX_KROGER_BRANCHES, type BranchRow, type StoreRow } from './storeMath';
import { refreshStores, removeStoreBranch, unfollowStore } from './storesApi';
import { useHouseholdStores } from './useHouseholdStores';

/** How long "Saved" stays before the line clears for the next one. */
const SAVED_FOR_MS = 5000;

/**
 * What a store change on this tab needs: run it, refresh every page's copy of
 * the stores, and say what happened, out loud for screen readers too.
 */
export interface StoreActions {
    /** The action that's running, so only its button shows as busy. */
    busy: string | null;
    run: (key: string, action: () => Promise<unknown>, saved: string) => Promise<boolean>;
}

/**
 * Shopping > Our stores (?tab=stores; store_picker_phase73, Dec 7, 2026).
 *
 * The stores and branches the household shops, saved for everyone in it.
 * Anyone in the household changes them, and every change saves at once. The
 * list's store choices, the pantry, the kitchen and the deals all read them.
 */
export function StoresPanel({ householdId }: { householdId: string }) {
    const confirm = useConfirm();
    const { stores, following, branchesByStore, loading, error } = useHouseholdStores(householdId);
    const sources = useDealSources();
    const krogerOn = sources.data?.kroger === true;

    const [busy, setBusy] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [saved, setSaved] = useState('');
    const savedTimer = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(savedTimer.current), []);

    const run = useCallback(
        async (key: string, action: () => Promise<unknown>, savedText: string) => {
            setBusy(key);
            setActionError(null);
            try {
                await action();
                await refreshStores(householdId);
                window.clearTimeout(savedTimer.current);
                setSaved(savedText);
                savedTimer.current = window.setTimeout(() => setSaved(''), SAVED_FOR_MS);
                return true;
            } catch (err) {
                setActionError(getErrorMessage(err));
                return false;
            } finally {
                setBusy(null);
            }
        },
        [householdId],
    );
    const actions: StoreActions = { busy, run };

    async function stopFollowing(store: StoreRow) {
        const branches = branchesByStore.get(store.id) ?? [];
        const ok = await confirm({
            title: `Stop following ${store.name}?`,
            description:
                (branches.length > 0
                    ? `Its ${branches.length === 1 ? 'branch is' : `${branches.length} branches are`} removed too. `
                    : '') + 'Items, prices and receipts already filed under it keep its name.',
            confirmLabel: 'Stop following',
            tone: 'danger',
        });
        if (!ok) return;
        await run(`unfollow:${store.id}`, () => unfollowStore(store.id), `${store.name} removed from your stores.`);
    }

    async function removeBranch(branch: BranchRow) {
        await run(`branch:${branch.id}`, () => removeStoreBranch(branch.id), `${branchLabel(branch)} removed.`);
    }

    return (
        <Page
            eyebrow="Shopping"
            title="Our stores"
            purpose="The stores and branches this household shops. Everyone in the household sees them and anyone can change them; the list, the pantry, the kitchen and the deals all use them."
            frame="work"
        >
            {error && <Alert tone="error">{error}</Alert>}
            {actionError && <Alert tone="error">{actionError}</Alert>}
            {/* Always on the page, so a screen reader hears each save */}
            <p className="stores-saved" role="status" aria-live="polite">
                {saved}
            </p>

            <section className="section" aria-labelledby="our-stores-title">
                <div className="section-head">
                    <h2 className="section-head__title" id="our-stores-title">
                        Where we shop
                    </h2>
                </div>

                {loading && stores.length === 0 ? (
                    <div className="center">
                        <Spinner />
                    </div>
                ) : following.length === 0 ? (
                    <div className="stores-empty">
                        <p className="stores-empty__title">No stores chosen yet</p>
                        <p className="stores-empty__text">
                            Find the stores near you below, or add one yourself. Until then the list files everything
                            under No store, and deals come only from shoppers&rsquo; reported prices.
                        </p>
                    </div>
                ) : (
                    <ul className="list-reset our-stores">
                        {following.map((store) => {
                            const branches = branchesByStore.get(store.id) ?? [];
                            const kroger = isKroger(store.name);
                            return (
                                <li key={store.id} className="our-store">
                                    <span className="store-chip store-chip--store">
                                        <span>{store.name}</span>
                                        <button
                                            type="button"
                                            className="store-chip__remove"
                                            aria-label={`Stop following ${store.name}`}
                                            disabled={busy !== null}
                                            onClick={() => void stopFollowing(store)}
                                        >
                                            <CloseIcon />
                                        </button>
                                    </span>
                                    {branches.length > 0 ? (
                                        <ul className="list-reset store-chips our-store__branches" aria-label={`${store.name} branches`}>
                                            {branches.map((branch) => (
                                                <li key={branch.id} className="store-chip">
                                                    <span>{branchLabel(branch)}</span>
                                                    <button
                                                        type="button"
                                                        className="store-chip__remove"
                                                        aria-label={`Remove the branch ${branchLabel(branch)}`}
                                                        disabled={busy !== null}
                                                        onClick={() => void removeBranch(branch)}
                                                    >
                                                        <CloseIcon />
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    ) : (
                                        <p className="our-store__note">Any branch</p>
                                    )}
                                    {kroger && krogerOn && (
                                        <p className="our-store__note">
                                            {branches.some((b) => b.source === 'kroger')
                                                ? `Kroger's prices come from these branches (up to ${MAX_KROGER_BRANCHES}).`
                                                : "Add a Kroger branch below to see that store's own prices."}
                                        </p>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>

            <StoreFinder householdId={householdId} stores={stores} branchesByStore={branchesByStore} krogerOn={krogerOn} actions={actions} />

            <ManualStoreForm householdId={householdId} stores={stores} actions={actions} />
        </Page>
    );
}
