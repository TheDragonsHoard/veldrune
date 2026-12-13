import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExternalLinkIcon } from '../../../components/icons';
import { Alert, Button, Row, RowList, Spinner, Stat, StatStrip } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { revealRow } from '../../../lib/listReveal';
import { formatCents } from '../../../lib/money';
import { addShoppingItem, type Store } from '../shoppingApi';
import { AdFilterBar } from './AdFilterBar';
import { AdShelf, type AdCardData, type AdQuickItem } from './AdShelf';
import { placesWithSales } from './adPlaces';
import { FLYER_PAGE, FlyerSaleGroups } from './FlyerSaleGroups';
import { groupFlyerSales } from './flyerGroups';
import { flyerDates } from './flyerText';
import { FlyersSection } from './FlyersSection';
import { useFlipp } from './flippApi';
import { useDealSources } from './dealsApi';
import { KrogerPricesPaused } from './KrogerPricesPaused';
import { AD_DEPARTMENTS, refreshWeeklyAd, useWeeklyAd, type AdItem } from './weeklyAdApi';

/** Rows shown at first, and how many more each "Show more" adds. */
const PAGE = 48;

type Sort = 'off' | 'price' | 'name';
const SORTS: { key: Sort; label: string }[] = [
    { key: 'off', label: 'Biggest savings' },
    { key: 'price', label: 'Lowest price' },
    { key: 'name', label: 'Name' },
];

const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const clockFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

const offOf = (i: AdItem) => Math.round(((i.regular_cents - i.sale_cents) / i.regular_cents) * 100);

interface Props {
    householdId: string;
    stores: Store[];
}

/**
 * Shopping > Weekly ad (owner, Dec 3, 2026): everything on sale at the
 * household's Kroger this week, to browse by department, search and add to the
 * list, plus links to the other stores' own ads (Walmart and Aldi have no free
 * API). Fetched every morning with the deals; Refresh works once an hour.
 */
export function WeeklyAdPanel({ householdId, stores }: Props) {
    const { data, loading, error } = useWeeklyAd(householdId);
    // The same cached copy Flyers near you reads: one request, shown twice
    const flipp = useFlipp(householdId);
    // Kroger's own ad is off while its terms keep its prices out (the flyers are not)
    const sources = useDealSources();
    const krogerPricesOn = sources.data?.kroger === true && sources.data.krogerPrices !== false;
    const [params, setParams] = useSearchParams();
    const department = params.get('dept');
    const query = params.get('adq') ?? '';
    const sort: Sort = SORTS.find((s) => s.key === params.get('adsort'))?.key ?? 'off';
    // One pager for the tab: each Show more adds a page to Kroger's list and to
    // every store's flyer block
    const [step, setStep] = useState(1);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);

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
        setStep(1);
    }

    const counts = useMemo(() => {
        const map = new Map<string, number>();
        for (const i of data?.items ?? []) map.set(i.department, (map.get(i.department) ?? 0) + 1);
        return map;
    }, [data?.items]);

    const list = useMemo(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        const filtered = (data?.items ?? []).filter((i) => {
            if (department && i.department !== department) return false;
            const text = `${i.name} ${i.brand ?? ''}`.toLowerCase();
            return words.every((w) => text.includes(w));
        });
        return filtered.sort((a, b) =>
            sort === 'price' ? a.sale_cents - b.sale_cents : sort === 'name' ? a.name.localeCompare(b.name) : offOf(b) - offOf(a) || a.name.localeCompare(b.name),
        );
    }, [data?.items, department, query, sort]);

    // The stores the household shops now (Our stores), not every one it has had
    const following = useMemo(() => stores.filter((s) => s.following), [stores]);
    const krogerStore = following.find((s) => /kroger/i.test(s.name)) ?? stores.find((s) => /kroger/i.test(s.name)) ?? null;

    // The flyer sales, one block per store the household follows (flyerGroups.ts)
    const flyerGroups = useMemo(() => groupFlyerSales(flipp.data, stores, query), [flipp.data, stores, query]);
    const flyerItemCount = flyerGroups.reduce((count, group) => count + group.items.length, 0);

    // The store chips, and the one chosen (?place=): Kroger's own list only
    // shows for its own store
    const place = params.get('place');
    const krogerId = krogerStore?.id ?? null;
    const krogerOn = !place || (krogerId !== null && place === krogerId);
    const saleKroger = krogerOn ? list : [];
    const saleFlyers = useMemo(
        () => (place ? flyerGroups.filter((group) => group.store.id === place) : flyerGroups),
        [flyerGroups, place],
    );
    const storeChips = useMemo(() => {
        // Kroger's ad and its flyer are the same store, so their rows count once
        const counts = new Map<string, { label: string; count: number }>();
        const add = (id: string, label: string, count: number) => {
            const held = counts.get(id);
            if (held) held.count += count;
            else counts.set(id, { label, count });
        };
        if (krogerId) add(krogerId, krogerStore?.name ?? 'Kroger', list.length);
        for (const group of flyerGroups) add(group.store.id, group.store.name, group.items.length);
        return placesWithSales(
            [...counts].map(([id, held]) => ({ id, label: held.label, count: held.count })),
            place,
        );
    }, [krogerId, krogerStore?.name, list.length, flyerGroups, place]);

    /** One card per store with sales here: Kroger's own ad, each flyer, or both. */
    const ads = useMemo<AdCardData[]>(() => {
        const cards = new Map<string, AdCardData>();
        if (krogerId && list.length > 0) {
            cards.set(krogerId, {
                storeId: krogerId,
                name: krogerStore?.name ?? 'Kroger',
                dates: data?.run?.ad_run_at ? `checked ${dayFormat.format(new Date(data.run.ad_run_at))}` : null,
                count: list.length,
                thumbnail: null,
                cuts: list
                    .map((item) => item.image_url)
                    .filter((url): url is string => Boolean(url))
                    .slice(0, 3),
                quick: [...list]
                    .sort((a, b) => offOf(b) - offOf(a))
                    .slice(0, 6)
                    .map((item) => ({
                        id: `ad-${item.id}`,
                        name: item.name,
                        brand: item.brand ?? null,
                        priceCents: item.sale_cents,
                        regularCents: item.regular_cents,
                        imageUrl: item.image_url ?? null,
                    })),
            });
        }
        for (const group of flyerGroups) {
            const quick: AdQuickItem[] = group.items.slice(0, 6).map((item) => ({
                id: `flyer-${item.itemId}`,
                name: item.name,
                brand: item.brand ?? null,
                priceCents: item.priceCents,
                regularCents: null,
                imageUrl: item.imageUrl ?? null,
            }));
            const held = cards.get(group.store.id);
            if (held) {
                // Kroger's own ad and its flyer are the same store, so one card
                held.count += group.items.length;
                held.quick = [...held.quick, ...quick].slice(0, 6);
                held.thumbnail ??= group.flyer.thumbnail;
                held.dates ??= flyerDates(group.flyer) || null;
            } else {
                cards.set(group.store.id, {
                    storeId: group.store.id,
                    name: group.store.name,
                    dates: flyerDates(group.flyer) || null,
                    count: group.items.length,
                    thumbnail: group.flyer.thumbnail,
                    cuts: group.items
                        .map((item) => item.imageUrl)
                        .filter((url): url is string => Boolean(url))
                        .slice(0, 3),
                    quick,
                });
            }
        }
        return [...cards.values()].sort((a, b) => a.name.localeCompare(b.name));
    }, [krogerId, krogerStore, list, flyerGroups, data]);

    /** A Quick look's Add to list, filed under the store the ad belongs to. */
    const quickAdd = useCallback(
        async (storeId: string, item: AdQuickItem) => {
            const store = stores.find((s) => s.id === storeId) ?? null;
            await addShoppingItem({
                householdId,
                name: item.name,
                quantity: null,
                notes: `On sale: ${formatCents(item.priceCents)}${store ? ` at ${store.name}` : ''}`,
                storeId: store?.id ?? null,
            });
        },
        [householdId, stores],
    );

    const krogerLimit = step * PAGE;
    const flyerLimit = step * FLYER_PAGE;
    // Every sale row the store chips add up to: Kroger's ad and each flyer's
    const adRows = list.length + flyerItemCount;
    const saleTotal = saleKroger.length + saleFlyers.reduce((count, group) => count + group.items.length, 0);
    const saleShown =
        Math.min(saleKroger.length, krogerLimit) +
        saleFlyers.reduce((count, group) => count + Math.min(group.items.length, flyerLimit), 0);
    const moreToShow =
        saleKroger.length > krogerLimit || saleFlyers.some((group) => group.items.length > flyerLimit);

    async function handleRefresh() {
        setBusy(true);
        setNotice(null);
        try {
            const result = await refreshWeeklyAd(householdId);
            if (result.fresh) setNotice({ tone: 'info', text: 'The ad was fetched within the hour; these are the latest sales.' });
            else if (result.items !== undefined)
                setNotice({
                    tone: result.failed ? 'info' : 'success',
                    text: `${result.items} item${result.items === 1 ? '' : 's'} on sale.${result.failed ? ` ${result.failed} of the searches didn't answer; the rest are shown.` : ''}`,
                });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(false);
        }
    }

    if (loading) {
        return (
            <div className="center">
                <Spinner />
            </div>
        );
    }
    if (error || !data) return <Alert tone="error">{error ?? "The weekly ad couldn't be loaded."}</Alert>;

    const run = data.run;
    const storeChanged = Boolean(data.locationId && run?.ad_location_id && run.ad_location_id !== data.locationId);
    const label = (storeChanged ? data.storeLabel : (run?.ad_store_label ?? data.storeLabel)) ?? 'your Kroger';
    const updated = run?.ad_run_at ? new Date(run.ad_run_at) : null;

    return (
        /* A section of the Shopping page, which already carries the h1 */
        <section className="section shopping-tab" aria-labelledby="weekly-ad-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="weekly-ad-title">
                        Weekly ad
                    </h2>
                    <p className="muted">
                        {sources.data?.kroger === true && !krogerPricesOn
                            ? "Kroger's own ad is paused under its terms. The flyers below are unaffected."
                            : data.locationId
                              ? `Everything on sale at ${label} this week. Kroger's printed ad may have a few more.`
                              : 'Choose a Kroger branch under Our stores, and everything on sale there shows up here.'}
                    </p>
                </div>
                {data.locationId ? (
                    <Button onClick={() => void handleRefresh()} loading={busy}>
                        {run?.ad_run_at && !storeChanged ? 'Refresh' : "Get this week's sales"}
                    </Button>
                ) : undefined}
            </div>
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
            {run?.ad_error && !notice && <Alert tone="info">Last time some searches failed: {run.ad_error}</Alert>}
            {sources.data?.kroger === true && !krogerPricesOn && <KrogerPricesPaused />}

            <StatStrip>
                <Stat
                    label="On sale"
                    value={adRows}
                    hint={adRows === 1 ? 'item in the ad and flyers' : 'items in the ad and flyers'}
                />
                <Stat label="Departments" value={counts.size} hint="to browse" />
                <Stat
                    label="Updated"
                    value={updated ? dayFormat.format(updated) : '—'}
                    hint={updated ? clockFormat.format(updated) : 'not fetched yet'}
                />
                {flyerGroups.length > 0 && (
                    <Stat
                        label="In the flyers"
                        value={flyerItemCount}
                        hint={`${flyerGroups.length} ${flyerGroups.length === 1 ? 'store' : 'stores'}`}
                    />
                )}
            </StatStrip>

            {!data.locationId && (
                <p className="section__note">
                    <Link className="link" to="?tab=stores">
                        Choose a Kroger branch
                    </Link>{' '}
                    under Our stores. The ad comes from the first one chosen.
                </p>
            )}

            {/* One search, one store filter and one pager for both sale lists */}
            {(list.length > 0 || flyerGroups.length > 0) && (
                <>
                    <AdFilterBar
                        label="Search the weekly ad"
                        placeholder="Search the ad and the flyers"
                        query={query}
                        onQuery={(value) => setParam('adq', value || null)}
                        sort={{
                            value: sort,
                            options: SORTS,
                            onChange: (key) => setParam('adsort', key === 'off' ? null : key),
                        }}
                        places={{
                            items: storeChips,
                            selected: place,
                            onSelect: (id) => setParam('place', id),
                            total: adRows,
                        }}
                    />
                </>
            )}

            {/* The ads themselves: a card each, quickly looked at or opened */}
            <AdShelf
                ads={ads}
                openStoreId={place}
                onOpen={(storeId) => setParam('place', storeId)}
                onClose={() => setParam('place', null)}
                onQuickAdd={quickAdd}
                searching={query.length > 0}
            />

            {data.locationId && run?.ad_run_at && data.items.length === 0 && (
                <p className="empty-line">No sales were found at your store this time. Try Refresh later.</p>
            )}

            {place !== null && (
                <section className="section ad-detail" aria-labelledby="ad-open">
                    <div className="section-head">
                        <h2 className="section-head__title" id="ad-open">
                            {ads.find((ad) => ad.storeId === place)?.name ?? 'The ad'}
                        </h2>
                        <Button variant="ghost" size="sm" onClick={() => setParam('place', null)}>
                            Back to all ads
                        </Button>
                    </div>
                    <p className="section__note">
                        Everything on sale in this ad this week. Add anything to the list as you read.
                    </p>
                    {krogerOn && (
                        <div className="ad-departments" role="group" aria-label="Department">
                            <button
                                type="button"
                                className="ad-chip"
                                aria-pressed={!department}
                                // The chip is drawn in capitals; "ALL 12" read as a name is the
                                // kind of short word a reader spells out, so it is named as written.
                                aria-label={`All ${data.items.length}`}
                                onClick={() => setParam('dept', null)}
                            >
                                All {data.items.length}
                            </button>
                            {AD_DEPARTMENTS.filter((d) => counts.has(d)).map((d) => (
                                <button
                                    key={d}
                                    type="button"
                                    className="ad-chip"
                                    aria-pressed={department === d}
                                    aria-label={`${d} ${counts.get(d)}`}
                                    onClick={() => setParam('dept', department === d ? null : d)}
                                >
                                    {d} {counts.get(d)}
                                </button>
                            ))}
                        </div>
                    )}
                    {krogerOn && list.length > 0 && (
                        <section className="section" aria-labelledby="ad-items">
                            <div className="section-head">
                                <h2 className="section-head__title" id="ad-items">
                                    On sale at Kroger
                                </h2>
                            </div>
                            <RowList label="On sale at Kroger">
                                {saleKroger.slice(0, krogerLimit).map((item) => (
                                    <AdRow key={item.id} householdId={householdId} item={item} store={krogerStore} />
                                ))}
                            </RowList>
                        </section>
                    )}
                    {krogerOn && data.items.length > 0 && list.length === 0 && (
                        <p className="empty-line">Nothing on sale matches that.</p>
                    )}

                    <FlyerSaleGroups
                        householdId={householdId}
                        id="ad-flyers"
                        groups={saleFlyers}
                        shown={flyerLimit}
                        variant="cards"
                        bare
                    />

                    {saleTotal > 0 ? (
                        <div className="ad-more">
                            <p className="section__note">
                                Showing {saleShown} of {saleTotal} on sale
                            </p>
                            {moreToShow && (
                                <Button variant="secondary" onClick={() => setStep((count) => count + 1)}>
                                    Show more
                                </Button>
                            )}
                        </div>
                    ) : (
                        <p className="empty-line">Nothing on sale at that store.</p>
                    )}
                </section>
            )}

            {/* Settings, not the point of the tab: folded away until wanted */}
            <details className="flyer-settings">
                <summary className="flyer-settings__summary">Flyer settings and stores</summary>
                <FlyersSection householdId={householdId} stores={stores} showItems={false} />
            </details>
        </section>
    );
}

function AdRow({ householdId, item, store }: { householdId: string; item: AdItem; store: Store | null }) {
    const [busy, setBusy] = useState(false);
    const [added, setAdded] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function add() {
        setBusy(true);
        setError(null);
        try {
            await addShoppingItem({
                householdId,
                name: item.name,
                quantity: null,
                notes: `On sale: ${formatCents(item.sale_cents)} at Kroger (was ${formatCents(item.regular_cents)})`,
                storeId: store?.id ?? null,
            });
            setAdded(true);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    const meta: ReactNode[] = [];
    if (item.size) meta.push(item.size);
    meta.push(`was ${formatCents(item.regular_cents)}`);
    meta.push(`${offOf(item)}% off`);
    if (error) meta.push(<span className="field__error">{error}</span>);

    return (
        <Row
            ref={revealRow}
            leading={item.image_url ? <img className="ad-thumb" src={item.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" /> : undefined}
            title={
                item.link ? (
                    <a className="link ad-row__name" href={item.link} target="_blank" rel="noopener noreferrer">
                        {item.name} <ExternalLinkIcon />
                    </a>
                ) : (
                    item.name
                )
            }
            meta={meta.map((part, index) => (
                <span key={index}>
                    {index > 0 && ' · '}
                    {part}
                </span>
            ))}
            figure={formatCents(item.sale_cents)}
            actions={
                <Button size="sm" variant="secondary" onClick={() => void add()} loading={busy} disabled={added}>
                    {added ? 'On the list' : 'Add to list'}
                </Button>
            }
        />
    );
}
