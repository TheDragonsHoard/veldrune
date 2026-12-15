import { useCallback, useId, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Spinner } from '../../../components/ui';
import { radiusText } from '../../location/locationMath';
import { formatMonthDay } from '../../../lib/dates';
import { useAsyncData } from '../../../lib/useAsyncData';
import { useHouseholdLocation } from '../../location/locationApi';
import type { StoreActions } from './StoresPanel';
import {
    addressLine,
    chainsNear,
    distanceKm,
    formatHours,
    formatMiles,
    isKroger,
    MAX_KROGER_BRANCHES,
    searchChains,
    storeForChain,
    type BranchRow,
    type ChainNear,
    type DirectoryOrigin,
    type KrogerBranch,
    type StoreRow,
} from './storeMath';
import {
    addStoreBranch,
    fetchKrogerBranches,
    fetchStoresNear,
    followStore,
    removeStoreBranch,
    type BranchInput,
} from './storesApi';

/** Branches shown for a chain before "Show more". */
const BRANCHES_SHOWN = 3;
/** Kroger's branch list is the same all day; the directory itself is kept 30 days by the function. */
const DAY_MS = 24 * 60 * 60_000;

interface FinderProps {
    householdId: string;
    stores: StoreRow[];
    branchesByStore: Map<string, BranchRow[]>;
    krogerOn: boolean;
    actions: StoreActions;
}

/**
 * Find stores near the household (its flyers ZIP, or else the garden's) or
 * near a city or ZIP someone types, nearest first. The store-directory
 * function asks the map; the browser never does. It asks no instance at all
 * since Dec 11, 2026 (both public Overpass servers refused the app), so the
 * answer's `no_source` reason is a state of its own rather than "no stores".
 * ?near= and ?sq= keep the search across a refresh.
 */
export function StoreFinder({ householdId, stores, branchesByStore, krogerOn, actions }: FinderProps) {
    const [params, setParams] = useSearchParams();
    const near = params.get('near')?.trim() ?? '';
    const storeQuery = params.get('sq') ?? '';
    const [typed, setTyped] = useState(near);

    function setParam(key: 'near' | 'sq', value: string) {
        setParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                if (value) next.set(key, value);
                else next.delete(key);
                return next;
            },
            { replace: true },
        );
    }

    function handleSearch(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setParam('near', typed.trim());
    }

    const load = useCallback(() => fetchStoresNear(householdId, near || null), [householdId, near]);
    const { data, loading, error, refresh } = useAsyncData(['stores-near', householdId, near], load, undefined, {
        staleTime: 60 * 60_000,
    });

    const { location } = useHouseholdLocation(householdId);

    const chains = useMemo(() => chainsNear(data?.places ?? []), [data]);
    // Kroger's own branch list is a source of its own, so it still works when
    // the map can't answer: it gets a chain of its own then. That is a resting
    // map, a failed look, or no map instance in use at all (no_source). When
    // the map did answer and found nothing in the radius, that answer stands.
    const mapGaveNothing = Boolean(error) || data?.reason === 'no_source';
    const allChains = useMemo<ChainNear[]>(() => {
        if (!krogerOn || !mapGaveNothing || chains.some((c) => isKroger(c.chain))) return chains;
        return [...chains, { chain: 'Kroger', key: 'kroger', places: [], nearestKm: Number.POSITIVE_INFINITY }];
    }, [chains, krogerOn, mapGaveNothing]);
    const shown = useMemo(() => searchChains(allChains, storeQuery), [allChains, storeQuery]);

    const krogerCount = useMemo(() => {
        let count = 0;
        for (const store of stores) {
            if (!store.following) continue;
            count += (branchesByStore.get(store.id) ?? []).filter((b) => b.source === 'kroger').length;
        }
        return count;
    }, [stores, branchesByStore]);

    // The household's own point stands in when the map can't answer, so
    // distances and Kroger's list still work from its ZIP.
    const origin: DirectoryOrigin | null = useMemo(() => {
        if (data?.origin) return data.origin;
        if (location && location.lat !== null && location.lon !== null) {
            return {
                label: location.label ?? `ZIP ${location.zip}`,
                zip: location.zip,
                lat: location.lat,
                lon: location.lon,
            };
        }
        return null;
    }, [data, location]);
    const where = data?.origin?.label || near || origin?.label || '';
    const krogerZip = data?.origin?.zip ?? (/^\d{5}$/.test(near) ? near : (location?.zip ?? null));

    // The results list, so the off state can show Kroger's own branches too
    const chainList = (
        <ul className="list-reset store-results">
            {shown.map((chain) => (
                <ChainResult
                    key={chain.key}
                    householdId={householdId}
                    chain={chain}
                    origin={origin}
                    zip={krogerZip}
                    store={storeForChain(stores, chain.chain)}
                    branchesByStore={branchesByStore}
                    kroger={krogerOn && isKroger(chain.chain)}
                    krogerFull={krogerCount >= MAX_KROGER_BRANCHES}
                    actions={actions}
                />
            ))}
        </ul>
    );

    return (
        <section className="section" aria-labelledby="find-stores-title">
            <div className="section-head">
                <h2 className="section-head__title" id="find-stores-title">
                    Find stores near you
                </h2>
            </div>

            <form className="store-search" onSubmit={handleSearch} role="search" aria-label="Stores near a place">
                <FormField label="City or ZIP" htmlFor="storeNear">
                    <Input
                        id="storeNear"
                        maxLength={80}
                        autoComplete="postal-code"
                        placeholder="37076 or Hermitage, TN"
                        value={typed}
                        onChange={(e) => setTyped(e.target.value)}
                    />
                </FormField>
                <Button type="submit" variant="secondary" loading={loading && typed.trim() === near}>
                    Search
                </Button>
                {near && (
                    <Button
                        variant="ghost"
                        onClick={() => {
                            setTyped('');
                            setParam('near', '');
                        }}
                    >
                        Back to home
                    </Button>
                )}
            </form>

            {/* Below the form, so Search lines up with the field rather than with this line */}
            {!near && <p className="section__note">{homeHint(data?.from)}</p>}

            <FormField label="Store name" htmlFor="storeQuery" hint="Narrows the stores below as you type.">
                <Input
                    id="storeQuery"
                    type="search"
                    maxLength={60}
                    placeholder="Kroger, Aldi, Publix"
                    value={storeQuery}
                    onChange={(e) => setParam('sq', e.target.value)}
                />
            </FormField>

            {loading && !data ? (
                <div className="stores-loading" role="status">
                    <Spinner />
                    <span>Looking for stores{near ? ` near ${near}` : ' near home'}&hellip;</span>
                </div>
            ) : data?.reason === 'no_zip' ? (
                <div className="stores-empty">
                    <p className="stores-empty__title">Where should we look?</p>
                    <p className="stores-empty__text">
                        The household has no ZIP saved yet. A Host can add it in Manage, with how far to look. You can
                        also type a city or ZIP above to see what&rsquo;s there without saving it.
                    </p>
                    <Link className="btn btn--primary btn--sm" to={`/h/${householdId}/manage`}>
                        Set the household location
                    </Link>
                </div>
            ) : data?.reason === 'not_found' ? (
                <div className="stores-empty">
                    <p className="stores-empty__title">That place wasn&rsquo;t found</p>
                    <p className="stores-empty__text">{data.error ?? 'Check the ZIP, or try a nearby one.'}</p>
                </div>
            ) : data?.reason === 'no_source' ? (
                <>
                    <div className="stores-empty">
                        <p className="stores-empty__title">Store lookups are off</p>
                        <p className="stores-empty__text">
                            Veldrune has no map source it is allowed to use, so no map is asked. Kroger&rsquo;s own
                            branch list still answers, and you can add any store yourself.
                        </p>
                    </div>
                    {shown.length > 0 && chainList}
                </>
            ) : (
                <>
                    {/* The map can be resting while Kroger's own list still answers */}
                    {error && (
                        <Alert tone="error">
                            <div className="stores-error">
                                <div className="stores-error__body">
                                    <p className="stores-error__title">
                                        We couldn&rsquo;t look up stores{near ? ` near ${near}` : ''}.
                                    </p>
                                    {/* The function's own words (and, in development, what broke behind them) */}
                                    <p className="stores-error__message">{error}</p>
                                </div>
                                <span className="stores-error__actions">
                                    <Button size="sm" variant="secondary" onClick={() => void refresh()}>
                                        Try again
                                    </Button>
                                    <Link className="btn btn--ghost btn--sm" to={`/h/${householdId}/manage`}>
                                        Household location
                                    </Link>
                                </span>
                            </div>
                        </Alert>
                    )}
                    {shown.length > 0 ? (
                        <>
                            <p className="section__note">
                                {shown.length} {shown.length === 1 ? 'store' : 'stores'}{' '}
                                {data
                                    ? `near ${where}, within ${radiusText(data.radius ?? 25)}, nearest first.`
                                    : `from Kroger's own store list${where ? ` near ${where}` : ''}.`}
                            </p>
                            {data?.stale && data.fetchedAt && (
                                <p className="section__note">
                                    {data.staleReason === 'no_source' ? (
                                        <>
                                            Store lookups are off, so these are the stores from{' '}
                                            {formatMonthDay(new Date(data.fetchedAt))}. A kept list is held for up to
                                            60 days; add a store yourself below if one is missing.
                                        </>
                                    ) : (
                                        <>
                                            The map is busy, so these are the stores from{' '}
                                            {formatMonthDay(new Date(data.fetchedAt))}. A kept list is held for up to
                                            60 days; a new search will try again.
                                        </>
                                    )}
                                </p>
                            )}
                            {chainList}
                            {data && (
                                <p className="stores-credit">
                                    {data.credits && data.credits.length > 0 ? (
                                        <>
                                            Store data{' '}
                                            {data.credits.map((credit, index) => (
                                                <span key={credit.text}>
                                                    {index > 0 ? ' · ' : ''}
                                                    <a className="link" href={credit.url} target="_blank" rel="noreferrer">
                                                        {credit.text}
                                                    </a>
                                                </span>
                                            ))}
                                            {data.fetchedAt
                                                ? ` · looked up ${formatMonthDay(new Date(data.fetchedAt))}`
                                                : ''}
                                            .
                                        </>
                                    ) : (
                                        <>
                                            {/* An app cached from before the credits arrived */}
                                            Store map data &copy;{' '}
                                            <a
                                                className="link"
                                                href="https://www.openstreetmap.org/copyright"
                                                target="_blank"
                                                rel="noreferrer"
                                            >
                                                OpenStreetMap contributors
                                            </a>
                                            {data.fetchedAt
                                                ? `, looked up ${formatMonthDay(new Date(data.fetchedAt))}`
                                                : ''}
                                            .
                                        </>
                                    )}
                                </p>
                            )}
                        </>
                    ) : data ? (
                        allChains.length === 0 ? (
                            <div className="stores-empty">
                                <p className="stores-empty__title">No stores found near {where}</p>
                                <p className="stores-empty__text">
                                    The map lists no grocery stores within {radiusText(data.radius ?? 25)}. A larger
                                    radius in Manage searches further; you can always add a store yourself below.
                                </p>
                                <Link className="btn btn--secondary btn--sm" to={`/h/${householdId}/manage`}>
                                    Change the radius
                                </Link>
                            </div>
                        ) : (
                            <div className="stores-empty">
                                <p className="stores-empty__title">
                                    No store near {where} matches &ldquo;{storeQuery}&rdquo;
                                </p>
                                <p className="stores-empty__text">
                                    Try another spelling, or add the store yourself below.
                                </p>
                            </div>
                        )
                    ) : null}
                </>
            )}
        </section>
    );
}

function homeHint(from: string | undefined): string {
    if (from === 'flyers') return 'Showing stores near the flyers ZIP. Type another place to look there.';
    if (from === 'garden') return "Showing stores near the garden's ZIP. Type another place to look there.";
    return 'A ZIP, or a city and state.';
}

/** One branch as the result list shows it, from the map or from Kroger's own list. */
interface BranchChoice {
    key: string;
    input: BranchInput;
    km: number | null;
}

interface ChainResultProps {
    householdId: string;
    chain: ChainNear;
    origin: DirectoryOrigin | null;
    /** The household's ZIP, for Kroger's list when the map gave no point. */
    zip: string | null;
    /** The household's store for this chain, if it has one. */
    store: StoreRow | undefined;
    branchesByStore: Map<string, BranchRow[]>;
    /** Kroger with its API on: branches come from Kroger, so its prices can be asked for. */
    kroger: boolean;
    krogerFull: boolean;
    actions: StoreActions;
}

function ChainResult({ householdId, chain, origin, zip, store, branchesByStore, kroger, krogerFull, actions }: ChainResultProps) {
    const headingId = useId();
    const [showAll, setShowAll] = useState(false);
    const following = store?.following === true;
    const chosen = store ? (branchesByStore.get(store.id) ?? []) : [];
    // The household's own spelling, so "kroger" and "Kroger" stay one store
    const storeName = store?.name ?? chain.chain;

    const mapChoices: BranchChoice[] = chain.places.map((place) => ({
        key: `osm:${place.id}`,
        input: {
            source: 'osm',
            sourceId: place.id,
            name: place.name,
            address: place.address,
            city: place.city,
            state: place.state,
            postal: place.postal,
            lat: place.lat,
            lon: place.lon,
            hours: place.hours,
        },
        km: place.km,
    }));

    // Kroger's list needs a point or a ZIP; the household's own point stands in
    // when the map is resting, so the branches still load.
    const krogerLoad = useCallback(async (): Promise<KrogerBranch[]> => {
        if (origin) return fetchKrogerBranches({ lat: origin.lat, lon: origin.lon });
        if (zip) return fetchKrogerBranches({ zip });
        return [];
    }, [origin, zip]);
    const krogerKey = origin ? `${origin.lat.toFixed(3)},${origin.lon.toFixed(3)}` : (zip ?? '');
    const krogerList = useAsyncData(['kroger-branches', krogerKey], krogerLoad, undefined, {
        enabled: kroger && krogerKey !== '',
        staleTime: DAY_MS,
    });
    const krogerChoices: BranchChoice[] = (krogerList.data ?? []).map((b) => ({
        key: `kroger:${b.id}`,
        input: {
            source: 'kroger',
            sourceId: b.id,
            name: b.name,
            address: b.address,
            city: b.city,
            state: b.state,
            postal: b.postal,
            lat: b.lat,
            lon: b.lon,
            hours: null,
        },
        km: origin && b.lat !== null && b.lon !== null ? distanceKm(origin.lat, origin.lon, b.lat, b.lon) : null,
    }));

    // Kroger's own list when it's there, since only its ids can be priced
    const choices = kroger && krogerChoices.length > 0 ? krogerChoices : mapChoices;
    const visible = showAll ? choices : choices.slice(0, BRANCHES_SHOWN);
    // From the branches themselves, so a chain with no map point still says how far
    const nearestKm = choices.reduce<number | null>(
        (min, choice) => (choice.km === null ? min : min === null ? choice.km : Math.min(min, choice.km)),
        null,
    );

    function isChosen(choice: BranchChoice) {
        return chosen.find((b) => b.source === choice.input.source && b.source_id === choice.input.sourceId);
    }

    function follow() {
        void actions.run(`follow:${chain.key}`, () => followStore(householdId, storeName), `${storeName} added to your stores.`);
    }

    function addBranch(choice: BranchChoice) {
        const label = [choice.input.name, choice.input.address].filter(Boolean).join(', ');
        void actions.run(
            `add:${choice.key}`,
            async () => {
                // Choosing a branch follows its store too
                const storeId = following && store ? store.id : await followStore(householdId, storeName);
                await addStoreBranch(storeId, choice.input);
            },
            `${label} added.`,
        );
    }

    function removeBranch(choice: BranchChoice, branch: BranchRow) {
        void actions.run(`remove:${choice.key}`, () => removeStoreBranch(branch.id), `${branch.name} removed.`);
    }

    return (
        <li className="store-result" aria-labelledby={headingId}>
            <div className="store-result__head">
                <h3 className="store-result__name" id={headingId}>
                    {storeName}
                </h3>
                {nearestKm !== null && (
                    <span className="store-result__near">Nearest {formatMiles(nearestKm)}</span>
                )}
                {following ? (
                    <span className="store-result__following">Following</span>
                ) : (
                    <Button size="sm" onClick={follow} loading={actions.busy === `follow:${chain.key}`} disabled={actions.busy !== null}>
                        Follow
                    </Button>
                )}
            </div>

            {kroger && krogerList.loading && !krogerList.data && (
                <p className="section__note">Asking Kroger for its branches&hellip;</p>
            )}
            {kroger && krogerList.error && (
                <p className="section__note">
                    {chain.places.length > 0
                        ? "Kroger's own branch list didn't load, so these come from the map and can't be priced."
                        : "Kroger's own branch list didn't load. Try again in a moment, or add the store yourself below."}
                </p>
            )}
            {kroger && !krogerList.loading && !krogerList.error && krogerChoices.length === 0 && chain.places.length === 0 && (
                <p className="section__note">Kroger lists no branches near this place.</p>
            )}
            {kroger && krogerFull && (
                <p className="section__note">
                    Kroger&rsquo;s prices come from up to {MAX_KROGER_BRANCHES} branches. Remove one above to choose another.
                </p>
            )}

            <ul className="list-reset store-branches" aria-label={`${storeName} branches`}>
                {visible.map((choice) => {
                    const branch = isChosen(choice);
                    const where = addressLine(choice.input);
                    const label = [choice.input.name, where].filter(Boolean).join(', ');
                    const blocked = !branch && choice.input.source === 'kroger' && krogerFull;
                    return (
                        <li key={choice.key} className="store-branch">
                            <span className="store-branch__text">
                                <span className="store-branch__name">{choice.input.name}</span>
                                <span className="store-branch__where">
                                    {[where, choice.km !== null ? formatMiles(choice.km) : null].filter(Boolean).join(' · ')}
                                </span>
                                {formatHours(choice.input.hours ?? null) && (
                                    <span className="store-branch__hours">
                                        Hours: {formatHours(choice.input.hours ?? null)}
                                    </span>
                                )}
                            </span>
                            {branch ? (
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    aria-label={`Remove ${label}`}
                                    loading={actions.busy === `remove:${choice.key}`}
                                    disabled={actions.busy !== null}
                                    onClick={() => removeBranch(choice, branch)}
                                >
                                    Remove
                                </Button>
                            ) : (
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    aria-label={`Add ${label}`}
                                    loading={actions.busy === `add:${choice.key}`}
                                    disabled={actions.busy !== null || blocked}
                                    onClick={() => addBranch(choice)}
                                >
                                    Add
                                </Button>
                            )}
                        </li>
                    );
                })}
            </ul>
            {choices.length > BRANCHES_SHOWN && (
                <Button size="sm" variant="ghost" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
                    {showAll ? 'Show fewer' : `Show ${choices.length - BRANCHES_SHOWN} more`}
                </Button>
            )}
        </li>
    );
}
