import { useCallback, useEffect, useRef, useState } from 'react';
import { CloseIcon } from '../../../components/icons';
import { Alert, Button, Caps, Spinner, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { useHouseholdLocation } from '../../location/locationApi';
import { radiusText } from '../../location/locationMath';
import { useDealSources } from '../deals/dealsApi';
import { ManualStoreForm } from './ManualStoreForm';
import { StoreFinder } from './StoreFinder';
import {
    branchDetail,
    branchKm,
    branchLabel,
    formatHours,
    formatMiles,
    isKroger,
    MAX_KROGER_BRANCHES,
    type BranchRow,
    type StoreRow,
} from './storeMath';
import { refreshStores, removeStoreBranch, setCurrentBranch, unfollowStore } from './storesApi';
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
 * Shopping > Our stores (?tab=stores; store_picker_phase73, Dec 7, 2026;
 * the household location and current branch with one_location_phase74).
 *
 * The stores and branches the household shops, saved for everyone in it,
 * searched within the household's radius of its ZIP. Anyone in the household
 * changes them, and every change saves at once. One branch is the current one:
 * the list always shows it, and switching is a single tap here or on the list.
 */
export function StoresPanel({ householdId }: { householdId: string }) {
    const confirm = useConfirm();
    const { stores, following, branchesByStore, currentBranch, loading, error } = useHouseholdStores(householdId);
    const { location } = useHouseholdLocation(householdId);
    const sources = useDealSources();
    const krogerOn = sources.data?.kroger === true;

    const [busy, setBusy] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [saved, setSaved] = useState('');
    const savedTimer = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(savedTimer.current), []);

    const origin = location && location.lat !== null && location.lon !== null ? { lat: location.lat, lon: location.lon } : null;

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

    async function shopHere(branch: BranchRow) {
        await run(`current:${branch.id}`, () => setCurrentBranch(branch.id), `Now shopping at ${branchLabel(branch)}.`);
    }

    const currentStore = currentBranch ? stores.find((s) => s.id === currentBranch.store_id) : null;

    return (
        /* A section of the Shopping page, which already carries the h1 */
        <section className="section shopping-tab" aria-labelledby="stores-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="stores-title">
                        Our stores
                    </h2>
                    <p className="muted">
                        {location
                            ? `The stores and branches this household shops within ${radiusText(location.radius_miles)} of ${location.label ?? `ZIP ${location.zip}`}. Everyone in the household sees them and anyone can change them.`
                            : 'The stores and branches this household shops. Everyone in the household sees them and anyone can change them.'}
                    </p>
                </div>
            </div>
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
                    {location && <span className="section-head__figure">Within {radiusText(location.radius_miles)}</span>}
                </div>

                {currentBranch ? (
                    <p className="our-store__current">
                        <Caps as="span" className="pill">
                            Shopping here
                        </Caps>{' '}
                        <strong>{currentStore?.name ?? currentBranch.name}</strong>
                        {branchDetail(currentBranch, currentStore?.name) && (
                            <span className="muted"> · {branchDetail(currentBranch, currentStore?.name)}</span>
                        )}
                        <span className="muted">. The list shows this location for everyone.</span>
                    </p>
                ) : (
                    following.length > 0 && (
                        <p className="section__note">
                            Pick a branch below and tap <strong>Shop here</strong>. The list will always show where
                            you&rsquo;re shopping.
                        </p>
                    )
                )}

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
                                            {branches.map((branch) => {
                                                const km = branchKm(origin, branch);
                                                const hours = formatHours(branch.opening_hours);
                                                const label = branchLabel(branch);
                                                return (
                                                    <li key={branch.id} className="store-chip store-chip--branch">
                                                        <span className="store-chip__name">{label}</span>
                                                        {(km !== null || hours) && (
                                                            <span className="store-chip__meta">
                                                                {[
                                                                    km === null ? null : formatMiles(km),
                                                                    hours ? `Hours: ${hours}` : null,
                                                                ]
                                                                    .filter(Boolean)
                                                                    .join(' · ')}
                                                            </span>
                                                        )}
                                                        <span className="store-chip__actions">
                                                            {branch.is_current ? (
                                                                <Caps as="span" className="pill">
                                                                    Shopping here
                                                                </Caps>
                                                            ) : (
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    aria-label={`Shop here at ${label}`}
                                                                    loading={busy === `current:${branch.id}`}
                                                                    disabled={busy !== null}
                                                                    onClick={() => void shopHere(branch)}
                                                                >
                                                                    Shop here
                                                                </Button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                className="store-chip__remove"
                                                                aria-label={`Remove the branch ${label}`}
                                                                disabled={busy !== null}
                                                                onClick={() => void removeBranch(branch)}
                                                            >
                                                                <CloseIcon />
                                                            </button>
                                                        </span>
                                                    </li>
                                                );
                                            })}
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
        </section>
    );
}
