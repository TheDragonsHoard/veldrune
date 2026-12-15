import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CloseIcon, ExternalLinkIcon } from '../../../components/icons';
import {
    Alert,
    Button,
    FormField,
    IconButton,
    Input,
    Row,
    RowList,
    Spinner,
    Stat,
    StatStrip,
} from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { formatMonthDay } from '../../../lib/dates';
import { revealRow } from '../../../lib/listReveal';
import { useAccess } from '../../members';
import { formatCents } from '../../../lib/money';
import { addShoppingItem, type Store } from '../shoppingApi';
import { branchDetail, branchLabel, storeForLabel, type BranchRow } from '../stores/storeMath';
import { storeForMerchant } from './storeMatch';
import {
    cheapestStores,
    dealsByPlace,
    groupDeals,
    percentOff,
    tidyName,
    type Deal,
    type DealReason,
    type PlaceBranch,
} from './dealMath';
import { AdFilterBar } from './AdFilterBar';
import { placesWithSales } from './adPlaces';
import { checkDealsNow, pinItem, refreshDeals, unpinItem, useDealSources, useDeals } from './dealsApi';
import { FlyerSaleGroups } from './FlyerSaleGroups';
import { groupFlyerSales, matchesWords, searchWords } from './flyerGroups';
import { KrogerPricesPaused } from './KrogerPricesPaused';
import { useFlipp } from './flippApi';

const REASON_TEXT: Record<DealReason, string> = {
    list: 'On your list',
    pinned: 'Watching',
    usual: 'You buy this often',
};

const SOURCE_TEXT: Record<Deal['source'], string> = {
    kroger: 'Kroger weekly price',
    open_prices: 'Reported on Open Prices',
    provider: 'Weekly ad',
    flipp: 'Store flyer',
};

const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const clockFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** The facts under a row's title, separated by middots rather than another box. */
function metaParts(parts: (ReactNode | null | false)[]): ReactNode {
    const kept = parts.filter(Boolean) as ReactNode[];
    return kept.map((part, index) => (
        <span key={index}>
            {index > 0 && ' · '}
            {part}
        </span>
    ));
}

interface DealsPanelProps {
    householdId: string;
    /** Every store the household has had; the ones it shops have .following. */
    stores: Store[];
    /** The branches it chose, by store (Shopping > Our stores). */
    branchesByStore: Map<string, BranchRow[]>;
}

/**
 * Shopping > Deals (owner, Dec 3, 2026): sales on what's on the list, what the
 * household buys most and anything pinned, from free sources (Kroger's API at
 * the chosen store, and Open Prices), plus where each item has been cheapest
 * in the household's own receipts and prices. Checked every morning, with one
 * notification a day when something is on sale. Deals are grouped by where to
 * buy them: each chosen branch, then each store, list items first.
 */
export function DealsPanel({ householdId, stores, branchesByStore }: DealsPanelProps) {
    const { data, loading, error } = useDeals(householdId);
    // The flyers the Weekly ad and Flyers tab read: the same cached copy
    const flipp = useFlipp(householdId);
    const sources = useDealSources();
    const [params, setParams] = useSearchParams();
    // One search for both tabs, kept in the URL as adq; one store as place
    const query = params.get('adq') ?? '';
    const place = params.get('place');
    const words = useMemo(() => searchWords(query), [query]);
    const access = useAccess(householdId);
    const isHost = access.can('manage_household');
    const [checking, setChecking] = useState(false);
    const [notice, setNotice] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);

    /** A filter, kept in the URL so the Weekly ad tab opens on the same words. */
    function setParam(name: string, value: string | null) {
        setParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                if (value) next.set(name, value);
                else next.delete(name);
                return next;
            },
            { replace: true },
        );
    }

    // Each chosen branch by id, named for its store
    const branchInfo = useMemo(() => {
        const names = new Map(stores.map((s) => [s.id, s.name]));
        const info = new Map<string, PlaceBranch & { storeId: string }>();
        for (const [storeId, branches] of branchesByStore) {
            for (const branch of branches) {
                const storeName = names.get(storeId) ?? branch.name;
                info.set(branch.id, { storeId, storeName, label: branchDetail(branch, storeName) });
            }
        }
        return info;
    }, [stores, branchesByStore]);

    // Only the stores the household follows now (Our stores): a chain it stopped
    // following stays on old items and receipts, but not in its deals. A price
    // reported with no store named has no store to filter.
    const followedStores = useMemo(() => stores.filter((s) => s.following), [stores]);
    const shownDeals = useMemo(() => {
        const followedIds = new Set(followedStores.map((s) => s.id));
        return (data?.deals ?? []).filter((deal) => {
            if (
                words.length > 0 &&
                !matchesWords(`${deal.item_name} ${deal.product_name} ${deal.brand ?? ''} ${deal.store_label ?? ''}`, words)
            )
                return false;
            if (deal.branch_id) {
                const storeId = branchInfo.get(deal.branch_id)?.storeId;
                return storeId ? followedIds.has(storeId) : false;
            }
            if (!deal.store_label) return true;
            return Boolean(
                storeForMerchant(deal.store_label, followedStores) ?? storeForLabel(followedStores, deal.store_label),
            );
        });
    }, [data?.deals, branchInfo, followedStores, words]);
    /** The household's store a deal belongs to, so Add to list files it there. */
    const storeIdFor = useCallback(
        (deal: Deal): string | null =>
            (deal.branch_id ? branchInfo.get(deal.branch_id)?.storeId : undefined) ??
            storeForLabel(stores, deal.store_label)?.id ??
            null,
        [branchInfo, stores],
    );
    // The store chosen in the chips (?place=) narrows both lists
    const placedDeals = useMemo(
        () => (place ? shownDeals.filter((deal) => storeIdFor(deal) === place) : shownDeals),
        [shownDeals, storeIdFor, place],
    );
    const groups = useMemo(() => groupDeals(placedDeals), [placedDeals]);
    const places = useMemo(() => dealsByPlace(placedDeals, branchInfo), [placedDeals, branchInfo]);
    const groupOf = useMemo(() => new Map(groups.map((g) => [g.itemKey, g])), [groups]);
    const flyerGroups = useMemo(() => groupFlyerSales(flipp.data, stores, query), [flipp.data, stores, query]);
    const shownFlyers = useMemo(
        () => (place ? flyerGroups.filter((group) => group.store.id === place) : flyerGroups),
        [flyerGroups, place],
    );
    /** The store chips: each followed store with sales here, and how many. */
    const storeChips = useMemo(() => {
        const counts = new Map<string, number>();
        for (const deal of shownDeals) {
            const id = storeIdFor(deal);
            if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
        }
        for (const group of flyerGroups) {
            counts.set(group.store.id, (counts.get(group.store.id) ?? 0) + group.items.length);
        }
        return placesWithSales(
            followedStores.map((store) => ({ id: store.id, label: store.name, count: counts.get(store.id) ?? 0 })),
            place,
        );
    }, [shownDeals, storeIdFor, flyerGroups, followedStores, place]);
    const saleRows = storeChips.reduce((count, store) => count + store.count, 0);
    const cheapest = useMemo(() => {
        const names = new Map(stores.map((s) => [s.id, s.name]));
        const keys = new Set((data?.watched ?? []).map((w) => w.item_key));
        return cheapestStores(data?.prices ?? [], names, keys);
    }, [data?.prices, data?.watched, stores]);

    async function handleCheck() {
        setChecking(true);
        setNotice(null);
        try {
            const result = await checkDealsNow(householdId);
            if (result.fresh) setNotice({ tone: 'info', text: 'Deals were checked a few minutes ago; these are the latest.' });
            else
                setNotice({
                    tone: result.error ? 'info' : 'success',
                    text: `Checked ${result.checked} item${result.checked === 1 ? '' : 's'}: ${result.found ? `${result.found} on sale` : 'nothing on sale right now'}.${result.error ? ` Some lookups failed (${result.error}).` : ''}`,
                });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setChecking(false);
        }
    }

    if (loading) {
        return (
            <div className="center">
                <Spinner />
            </div>
        );
    }
    if (error || !data) return <Alert tone="error">{error ?? "Deals couldn't be loaded."}</Alert>;

    const krogerOn = sources.data?.kroger ?? false;
    // An older function doesn't send this; prices were on then
    const krogerPrices = sources.data?.krogerPrices !== false;
    const usualCount = data.watched.filter((w) => w.reason === 'usual').length;
    const listCount = data.watched.filter((w) => w.reason === 'list').length;
    const watchedWithHistory = data.watched.filter((w) => cheapest.has(w.item_key));
    const lastRun = data.run?.last_run_at ? new Date(data.run.last_run_at) : null;

    return (
        /* A section of the Shopping page, which already carries the h1 */
        <section className="section shopping-tab" aria-labelledby="deals-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="deals-title">
                        Deals
                    </h2>
                    <p className="muted">
                        {`Sales on your list, the ${usualCount === 1 ? 'thing' : `${usualCount} things`} you buy most, and anything you pin. Checked every morning.`}
                    </p>
                </div>
                <Button onClick={() => void handleCheck()} loading={checking} disabled={data.watched.length === 0}>
                    Check now
                </Button>
            </div>
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            <StatStrip>
                {/* Every sale row, the same total the store chips add up to; the
                    section below narrows it to what the household watches. */}
                <Stat label="On sale" value={saleRows} hint={saleRows === 1 ? 'item at your stores' : 'items at your stores'} />
                <Stat
                    label="Watching"
                    value={data.watched.length}
                    hint={`${listCount} on your list · ${data.watches.length} pinned`}
                />
                <Stat
                    label="Last checked"
                    value={lastRun ? dayFormat.format(lastRun) : '—'}
                    hint={lastRun ? clockFormat.format(lastRun) : 'not checked yet'}
                />
            </StatStrip>

            <SourcesSetup
                isHost={isHost}
                krogerOn={krogerOn}
                krogerPrices={krogerPrices}
                stores={stores}
                branchesByStore={branchesByStore}
            />

            <section className="section" aria-labelledby="deals-on-sale">
                <div className="section-head">
                    <h2 className="section-head__title" id="deals-on-sale">
                        On sale now
                    </h2>
                    <span className="section-head__figure">{groups.length > 0 ? `${groups.length} watched` : 'all quiet'}</span>
                </div>
                <AdFilterBar
                    label="Search the deals and flyers"
                    placeholder="Search deals and flyers"
                    query={query}
                    onQuery={(value) => setParam('adq', value || null)}
                    places={{ items: storeChips, selected: place, onSelect: (id) => setParam('place', id), total: saleRows }}
                />
                {shownDeals.length < data.deals.length && (
                    <p className="section__note">
                        Deals at stores you don't follow are hidden.{' '}
                        <Link className="link" to="?tab=stores">
                            Follow a store
                        </Link>{' '}
                        to see them here.
                    </p>
                )}
                {groups.length === 0 ? (
                    <>
                    <p className="empty-line">
                        {place
                            ? 'Nothing on sale at that store.'
                            : query
                              ? 'Nothing on sale matches that search.'
                              : data.run?.last_run_at
                                ? 'Nothing you watch is on sale right now.'
                                : 'No deals yet. Check now, or wait for the morning check.'}
                    </p>
                    {!data.run?.sources?.includes('flipp') && (
                        <p className="section__note">
                            {krogerPrices
                                ? 'Kroger shares its prices through an API; other stores share their sales only in their own flyers.'
                                : 'Other stores share their sales only in their own flyers.'}{' '}
                            <Link className="link" to="?tab=ad">
                                Turn on Flyers near you
                            </Link>{' '}
                            (a Host adds the ZIP) and the chains Flipp carries show their deals here too.
                        </p>
                    )}
                    </>
                ) : (
                    places.map((place) => {
                        const title = place.branchLabel ? `${place.storeName}, ${place.branchLabel}` : place.storeName;
                        return (
                            <div key={place.key} className="deal-place">
                                <h3 className="deal-place__title">
                                    {place.storeName}
                                    {place.branchLabel && <span className="deal-place__branch">{place.branchLabel}</span>}
                                </h3>
                                <RowList label={`On sale at ${title}`}>
                                    {place.deals.map((deal) => (
                                        <DealRow
                                            key={deal.id}
                                            householdId={householdId}
                                            itemName={groupOf.get(deal.item_key)?.itemName ?? deal.item_name}
                                            deal={deal}
                                            storeId={storeIdFor(deal)}
                                        />
                                    ))}
                                </RowList>
                            </div>
                        );
                    })
                )}
            </section>

            {/* The same flyer sales the Weekly ad tab lists, grouped by store */}
            <FlyerSaleGroups householdId={householdId} id="deals-flyers" groups={shownFlyers} variant="cards" />

            {watchedWithHistory.length > 0 && (
                <section className="section" aria-labelledby="deals-cheapest">
                    <div className="section-head">
                        <h2 className="section-head__title" id="deals-cheapest">
                            Where it's cheapest for you
                        </h2>
                        <span className="section-head__figure">your own prices</span>
                    </div>
                    <p className="section__note">
                        The last price at each store you've bought it, from your receipts and list prices.
                    </p>
                    <RowList label="Where it's cheapest">
                        {watchedWithHistory.map((w) => {
                            const prices = cheapest.get(w.item_key)!;
                            const [best, ...rest] = prices;
                            const others = rest.map((p) => `${p.storeName} ${formatCents(p.cents)}`).join(' · ');
                            return (
                                <Row
                                    key={w.item_key}
                                    title={tidyName(w.item_name)}
                                    // The figure is the cheapest price, so name the store it was paid at
                                    meta={`Cheapest at ${best.storeName}${others ? ` · ${others}` : ''}`}
                                    figure={formatCents(best.cents)}
                                />
                            );
                        })}
                    </RowList>
                </section>
            )}

            <Watching householdId={householdId} watches={data.watches} listCount={listCount} usualCount={usualCount} />
        </section>
    );
}

interface DealRowProps {
    householdId: string;
    itemName: string;
    deal: Deal;
    /** The household's store it's sold at, so the item lands under it on the list. */
    storeId: string | null;
}

/** One offer, on its own rule: the item and its price, what it saves, then what it is. */
function DealRow({ householdId, itemName, deal, storeId }: DealRowProps) {
    const [busy, setBusy] = useState(false);
    const [added, setAdded] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const off = percentOff(deal);
    const product = [deal.brand && !deal.product_name.startsWith(deal.brand) ? deal.brand : null, deal.product_name, deal.size]
        .filter(Boolean)
        .join(' · ');

    async function addToList() {
        setBusy(true);
        setError(null);
        try {
            await addShoppingItem({
                householdId,
                name: tidyName(itemName),
                quantity: null,
                notes: `On sale: ${formatCents(deal.sale_cents)}${deal.store_label ? ` at ${deal.store_label}` : ''}`,
                storeId,
            });
            setAdded(true);
            await refreshDeals(householdId);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Row
            ref={revealRow}
            title={tidyName(itemName)}
            meta={
                <>
                    {metaParts([
                        off !== null ? <strong className="deal-off">{off}% off</strong> : null,
                        REASON_TEXT[deal.reason],
                        product,
                        SOURCE_TEXT[deal.source],
                        deal.seen_on ? `seen ${formatMonthDay(deal.seen_on)}` : null,
                        deal.link ? (
                            <a className="link" href={deal.link} target="_blank" rel="noopener noreferrer">
                                View <ExternalLinkIcon />
                            </a>
                        ) : null,
                    ])}
                    {error && <span className="field__error"> {error}</span>}
                </>
            }
            figure={
                <>
                    {formatCents(deal.sale_cents)}
                    {deal.regular_cents && <s className="deal-was">{formatCents(deal.regular_cents)}</s>}
                </>
            }
            actions={
                deal.reason !== 'list' ? (
                    <Button size="sm" variant="secondary" onClick={() => void addToList()} loading={busy} disabled={added}>
                        {added ? 'On the list' : 'Add to list'}
                    </Button>
                ) : undefined
            }
        />
    );
}

interface SourcesSetupProps {
    isHost: boolean;
    krogerOn: boolean;
    /** False while Kroger's terms keep its prices out of Veldrune. */
    krogerPrices: boolean;
    stores: Store[];
    branchesByStore: Map<string, BranchRow[]>;
}

/**
 * Where the prices come from: Kroger's own prices at the household's chosen
 * Kroger branches (up to three, chosen by anyone on Our stores), and reported
 * prices everywhere. Kroger is off until its free keys are added.
 */
function SourcesSetup({ isHost, krogerOn, krogerPrices, stores, branchesByStore }: SourcesSetupProps) {
    const following = stores.filter((s) => s.following);
    const krogerBranches = following.flatMap((s) => (branchesByStore.get(s.id) ?? []).filter((b) => b.source === 'kroger'));

    return (
        <section className="section" aria-labelledby="deals-sources">
            <div className="section-head">
                <h2 className="section-head__title" id="deals-sources">
                    Where the prices come from
                </h2>
                <Link className="link" to="?tab=stores">
                    {following.length === 0 ? 'Choose stores' : 'Change stores'}
                </Link>
            </div>
            {krogerOn && !krogerPrices ? (
                <KrogerPricesPaused />
            ) : !krogerOn ? (
                <Alert tone="info">
                    Kroger sales are off until Kroger's free developer keys are added.
                    {isHost
                        ? ' Create an account at developer.kroger.com, register an app for the Products API, and add its client ID and secret to Supabase as KROGER_CLIENT_ID and KROGER_CLIENT_SECRET.'
                        : ' Ask the Host to set it up.'}{' '}
                    Meanwhile, Open Prices and your own price history still work.
                </Alert>
            ) : krogerBranches.length === 0 ? (
                <p className="section__note">
                    No Kroger branch is chosen, so Kroger's own prices aren't checked. Add one under Our stores.
                </p>
            ) : (
                <p className="section__note">Kroger's own prices at {krogerBranches.map((b) => branchLabel(b)).join('; ')}.</p>
            )}
            <p className="section__note">
                {following.length > 0 ? `Your stores: ${following.map((s) => s.name).join(', ')}. ` : 'No stores chosen yet. '}
                Other stores have no free price source; their sales show here when shoppers report them on Open Prices, and
                in their weekly ads.
            </p>
            <p className="section__note">
                Reported prices from{' '}
                <a className="link" href="https://prices.openfoodfacts.org" target="_blank" rel="noopener noreferrer">
                    Open Prices
                </a>
                , © Open Prices contributors (ODbL).
            </p>
        </section>
    );
}

interface WatchingProps {
    householdId: string;
    watches: { id: string; name: string }[];
    listCount: number;
    usualCount: number;
}

/** Pinned items, watched even when they're not on the list. */
function Watching({ householdId, watches, listCount, usualCount }: WatchingProps) {
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function add(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (name.trim().length < 2) return;
        setBusy(true);
        setError(null);
        try {
            await pinItem(householdId, name);
            setName('');
            await refreshDeals(householdId);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function remove(id: string) {
        setError(null);
        try {
            await unpinItem(id);
            await refreshDeals(householdId);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    return (
        <section className="section" aria-labelledby="deals-watching">
            <div className="section-head">
                <h2 className="section-head__title" id="deals-watching">
                    Watching
                </h2>
                {watches.length > 0 && <span className="section-head__figure">{watches.length} pinned</span>}
            </div>
            <p className="section__note">
                Always watched: the {listCount} item{listCount === 1 ? '' : 's'} on your list and {usualCount} you buy most. Pin anything
                else you'd buy on sale.
            </p>
            {watches.length > 0 && (
                <RowList label="Pinned items">
                    {watches.map((w) => (
                        <Row
                            key={w.id}
                            title={w.name}
                            actions={<IconButton label={`Stop watching ${w.name}`} icon={<CloseIcon />} size="sm" onClick={() => void remove(w.id)} />}
                        />
                    ))}
                </RowList>
            )}
            <form className="deals-zip section__form" onSubmit={(e) => void add(e)}>
                <FormField label="Pin an item" htmlFor="dealsPin">
                    <Input id="dealsPin" value={name} maxLength={80} placeholder="Coffee, paper towels…" onChange={(e) => setName(e.target.value)} />
                </FormField>
                <Button type="submit" variant="secondary" loading={busy}>
                    Pin
                </Button>
            </form>
            {error && <p className="field__error">{error}</p>}
        </section>
    );
}
