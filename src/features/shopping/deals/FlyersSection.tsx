import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Row, RowList, Spinner } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { revealRow } from '../../../lib/listReveal';
import { useAccess } from '../../members';
import { formatCents } from '../money';
import { addShoppingItem, type Store } from '../shoppingApi';
import {
    refreshFlyers,
    requestFlippStore,
    setFlippStores,
    setFlyers,
    useFlipp,
    useFlyersOnOpen,
    type Flyer,
    type FlyerItem,
} from './flippApi';
import { flyerDates } from './flyerText';
import { storeForMerchant } from './storeMatch';

const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

interface Props {
    householdId: string;
    /** Every store the household has had; the ones it shops have .following. */
    stores: Store[];
    /** The Weekly ad tab lists the sale items itself, grouped by store. */
    showItems?: boolean;
}

/**
 * Shopping > Weekly ad > Flyers near you (Dec 7, 2026).
 *
 * The stores' own sale flyers, from Flipp, the aggregator behind most grocery
 * stores' weekly ad pages. Off until the Host turns it on, because the endpoint
 * is unofficial and only a ZIP code is sent.
 *
 * The household chooses which of Flipp's stores it wants (flipp_stores_phase69,
 * none chosen meaning all of them), and a store Flipp doesn't carry can be
 * asked for, which is recorded for the household rather than pretended.
 */
export function FlyersSection({ householdId, stores, showItems = true }: Props) {
    const { data, loading, error } = useFlipp(householdId);
    const { can } = useAccess(householdId);
    const isHost = can('manage_household');
    const [params, setParams] = useSearchParams();

    const [zip, setZip] = useState('');
    const [busy, setBusy] = useState<'set' | 'off' | 'refresh' | 'stores' | null>(null);
    const [notice, setNotice] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);

    /** The stores being picked, before Save; null means "as saved". */
    const [pick, setPick] = useState<string[] | null>(null);
    const [asked, setAsked] = useState('');

    // Missing, or older than the daily job's own 20 hours: look once, on opening
    useFlyersOnOpen(householdId, Boolean(data?.enabled), data?.run.at ?? null, (data?.flyers.length ?? 0) > 0);

    // Only the stores the household follows now (Our stores): a chain it stopped
    // following keeps its old flyers in the table, but isn't shown or priced here
    const followedStores = useMemo(() => stores.filter((s) => s.following), [stores]);
    const allFlyers = useMemo(
        () => (data?.flyers ?? []).filter((flyer) => storeForMerchant(flyer.merchant, followedStores) !== null),
        [data, followedStores],
    );
    const items = useMemo(() => data?.items ?? [], [data]);
    const chosen = useMemo(() => data?.merchants ?? [], [data]);
    /** Every store Flipp answered with, so the picker opens with all of them ticked. */
    const allMerchants = useMemo(() => [...new Set(allFlyers.map((flyer) => flyer.merchant))], [allFlyers]);
    const draft = pick ?? (chosen.length ? chosen : allMerchants);

    const flyers = useMemo(
        () => (chosen.length ? allFlyers.filter((flyer) => chosen.includes(flyer.merchant)) : allFlyers),
        [allFlyers, chosen],
    );
    /** One chip per store: a store that sent two books shows the bigger one. */
    const storeFlyers = useMemo(() => {
        const best = new Map<string, Flyer>();
        for (const candidate of flyers) {
            const key = candidate.merchant.toLowerCase();
            const held = best.get(key);
            if (!held || candidate.itemCount > held.itemCount) best.set(key, candidate);
        }
        return [...best.values()];
    }, [flyers]);
    const shown = Number(params.get('flyer')) || storeFlyers[0]?.flyerId || null;
    const flyer = storeFlyers.find((f) => f.flyerId === shown) ?? storeFlyers[0] ?? null;

    const flyerItems = useMemo(
        () => (flyer ? items.filter((item) => item.flyerId === flyer.flyerId) : []),
        [items, flyer],
    );
    /** The household's own store for this flyer, so its items land on the list under it. */
    const flyerStore = useMemo(
        () => (flyer ? storeForMerchant(flyer.merchant, followedStores) : null),
        [flyer, followedStores],
    );

    function choose(flyerId: number) {
        setParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                if (flyerId === storeFlyers[0]?.flyerId) next.delete('flyer');
                else next.set('flyer', String(flyerId));
                return next;
            },
            { replace: true },
        );
    }

    function toggleStore(merchant: string) {
        setPick((current) => {
            const list = current ?? (chosen.length ? chosen : allMerchants);
            return list.includes(merchant) ? list.filter((m) => m !== merchant) : [...list, merchant];
        });
    }

    async function handleTurnOn() {
        setBusy('set');
        setNotice(null);
        try {
            const result = await setFlyers(householdId, true, zip.trim());
            setNotice({
                tone: result.error ? 'info' : 'success',
                text: result.error
                    ? result.error
                    : `${result.flyers ?? 0} flyer${result.flyers === 1 ? '' : 's'}, ${result.items ?? 0} item${result.items === 1 ? '' : 's'}.`,
            });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    async function handleRefresh() {
        setBusy('refresh');
        setNotice(null);
        try {
            const result = await refreshFlyers(householdId);
            setNotice({
                tone: result.error ? 'info' : 'success',
                text: result.error ?? `${result.flyers ?? 0} flyers, ${result.items ?? 0} items on sale.`,
            });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    async function handleTurnOff() {
        setBusy('off');
        setNotice(null);
        try {
            await setFlyers(householdId, false);
            setNotice({ tone: 'info', text: 'Flyers are off, and what was fetched has been removed.' });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    async function handleSaveStores(next: string[]) {
        setBusy('stores');
        setNotice(null);
        try {
            await setFlippStores(householdId, next);
            setPick(null);
            setNotice({
                tone: 'success',
                text: next.length ? `Showing ${next.length} ${next.length === 1 ? 'store' : 'stores'}.` : 'Showing every store Flipp lists.',
            });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    async function handleAsk() {
        const name = asked.trim();
        if (name.length < 2) return;
        setBusy('stores');
        setNotice(null);
        try {
            await requestFlippStore(householdId, name, '');
            setAsked('');
            setNotice({ tone: 'success', text: `Asked for ${name}. It shows up here once Flipp carries it.` });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    if (loading) {
        return (
            <div className="center">
                <Spinner />
            </div>
        );
    }
    if (error || !data) return <Alert tone="error">{error ?? "The flyers couldn't be loaded."}</Alert>;

    if (!data.enabled) {
        return (
            <section className="section" aria-labelledby="flyers-off">
                <div className="section-head">
                    <h2 className="section-head__title" id="flyers-off">
                        Flyers near you
                    </h2>
                    <span className="section-head__figure">off</span>
                </div>
                <p className="section__note">
                    The stores' own sale flyers, brought in by Flipp. Turning this on sends only your ZIP code, once a
                    day or when you ask, and saves the flyers' prices here. It stays off until someone turns it on.
                </p>
                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
                {isHost ? (
                    <>
                        <FormField
                            label="ZIP code"
                            htmlFor="flyer-zip"
                            hint={
                                data.zip
                                    ? `Leave empty to use the garden's ZIP (${data.zip}).`
                                    : "Leave empty to use the garden's ZIP; add one there if you haven't."
                            }
                        >
                            <Input
                                id="flyer-zip"
                                inputMode="numeric"
                                autoComplete="postal-code"
                                maxLength={5}
                                value={zip}
                                onChange={(e) => setZip(e.target.value.replace(/\D/g, '').slice(0, 5))}
                            />
                        </FormField>
                        <div className="section__actions">
                            <Button loading={busy === 'set'} onClick={() => void handleTurnOn()}>
                                Turn on flyers
                            </Button>
                        </div>
                    </>
                ) : (
                    <p className="section__note">The Host can turn this on.</p>
                )}
            </section>
        );
    }

    return (
        <section className="section" aria-labelledby="flyers">
            <div className="section-head">
                <h2 className="section-head__title" id="flyers">
                    Flyers near you
                </h2>
                <span className="section-head__figure">
                    {storeFlyers.length} {storeFlyers.length === 1 ? 'store' : 'stores'} · {items.length} items
                </span>
            </div>
            <p className="section__note">
                The stores' own flyers, from Flipp{data.zip ? ` for ${data.zip}` : ''}. Prices are the flyer's and can
                change; the store has the last word.
            </p>

            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
            {!notice && data.run.error && <Alert tone="info">{data.run.error}</Alert>}

            <div className="section__actions">
                <Button variant="secondary" loading={busy === 'refresh'} onClick={() => void handleRefresh()}>
                    Get the flyers again
                </Button>
                {isHost && (
                    <Button variant="ghost" loading={busy === 'off'} onClick={() => void handleTurnOff()}>
                        Turn off
                    </Button>
                )}
            </div>

            {allMerchants.length > 0 && (
                <div className="flyer-picker">
                    <h3 className="flyer-picker__title">
                        Stores to show ({draft.length} of {allMerchants.length})
                    </h3>
                    <p className="section__note">
                        Every store Flipp found near you starts picked. Untick the ones you never shop, then save;
                        everyone in the household sees the same list.
                    </p>
                    <div className="ad-departments" role="group" aria-label="Stores to show">
                        {allMerchants.map((merchant) => (
                            <button
                                key={merchant}
                                type="button"
                                className="ad-chip"
                                aria-pressed={draft.includes(merchant)}
                                onClick={() => toggleStore(merchant)}
                            >
                                {merchant}
                            </button>
                        ))}
                    </div>
                    <div className="section__actions">
                        <Button size="sm" loading={busy === 'stores'} onClick={() => void handleSaveStores(draft)}>
                            Save stores
                        </Button>
                        <Button
                            size="sm"
                            variant="ghost"
                            loading={busy === 'stores'}
                            disabled={draft.length === allMerchants.length}
                            onClick={() => void handleSaveStores([])}
                        >
                            Show every store
                        </Button>
                    </div>
                    <p className="section__note">
                        Flyers cover a whole area. The branches you shop, and the Kroger branches its prices come
                        from, are chosen under <Link className="link" to="?tab=stores">Our stores</Link>.
                    </p>
                </div>
            )}

            {storeFlyers.length === 0 ? (
                <p className="empty-line">
                    {allFlyers.length
                        ? 'None of your stores has a flyer right now. Pick another store above, or get the flyers again.'
                        : data.run.at
                          ? 'No flyers came back. Try again later, or check the ZIP code.'
                          : `Looking for flyers near ${data.zip ?? 'you'}…`}
                </p>
            ) : (
                <>
                    <div className="ad-departments" role="group" aria-label="Store flyer">
                        {storeFlyers.map((storeFlyer) => (
                            <button
                                key={storeFlyer.flyerId}
                                type="button"
                                className="ad-chip"
                                aria-pressed={flyer?.flyerId === storeFlyer.flyerId}
                                onClick={() => choose(storeFlyer.flyerId)}
                            >
                                {storeFlyer.merchant} {storeFlyer.itemCount}
                            </button>
                        ))}
                    </div>

                    {flyer && (
                        <div className="flyer-head">
                            {flyer.thumbnail && (
                                <img className="flyer-head__thumb" src={flyer.thumbnail} alt="" loading="lazy" />
                            )}
                            <div>
                                <h3 className="flyer-head__store">{flyer.merchant}</h3>
                                <p className="muted">
                                    {[
                                        flyerDates(flyer),
                                        `${flyerItems.length} items on sale`,
                                        flyerStore ? `adds to ${flyerStore.name}` : null,
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </p>
                            </div>
                        </div>
                    )}

                    {!showItems ? (
                        <p className="section__note">
                            Its sale items are listed above under On sale at your other stores, with every store's.
                        </p>
                    ) : flyerItems.length === 0 ? (
                        <p className="empty-line">This flyer's items didn't come back. Try again later.</p>
                    ) : (
                        <RowList label={`On sale in the ${flyer?.merchant ?? 'store'} flyer`}>
                            {flyerItems.map((item) => (
                                <FlyerRow
                                    key={item.itemId}
                                    householdId={householdId}
                                    item={item}
                                    merchant={flyer?.merchant ?? ''}
                                    store={flyerStore}
                                />
                            ))}
                        </RowList>
                    )}
                </>
            )}

            <div className="flyer-ask">
                <h3 className="flyer-picker__title">Don't see your store?</h3>
                <p className="section__note">
                    Flipp carries the flyers; Veldrune can only show the ones it has. Ask for a store and it's noted
                    here; it appears by itself once Flipp carries it.
                </p>
                <FormField label="Store name" htmlFor="flyer-ask" hint="The name as it's written on the store.">
                    <Input
                        id="flyer-ask"
                        value={asked}
                        maxLength={80}
                        onChange={(e) => setAsked(e.target.value)}
                    />
                </FormField>
                <div className="section__actions">
                    <Button
                        size="sm"
                        variant="secondary"
                        loading={busy === 'stores'}
                        disabled={asked.trim().length < 2}
                        onClick={() => void handleAsk()}
                    >
                        Ask for this store
                    </Button>
                </div>
                {data.requests.length > 0 && (
                    <p className="muted">
                        Asked for:{' '}
                        {data.requests
                            .map((request) => `${request.merchant} (${dayFormat.format(new Date(request.at))})`)
                            .join(' · ')}
                    </p>
                )}
            </div>
        </section>
    );
}

export function FlyerRow({
    householdId,
    item,
    merchant,
    store,
}: {
    householdId: string;
    item: FlyerItem;
    merchant: string;
    store: Store | null;
}) {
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
                notes: `On sale: ${formatCents(item.priceCents)}${merchant ? ` at ${merchant}` : ''} (flyer)`,
                storeId: store?.id ?? null,
            });
            setAdded(true);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    const meta = [item.brand, error ? <span className="field__error">{error}</span> : null].filter(Boolean);

    return (
        <Row
            ref={revealRow}
            leading={
                item.imageUrl ? (
                    <img className="ad-thumb" src={item.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                ) : undefined
            }
            title={item.name}
            meta={meta.map((part, index) => (
                <span key={index}>
                    {index > 0 && ' · '}
                    {part}
                </span>
            ))}
            figure={formatCents(item.priceCents)}
            actions={
                <Button size="sm" variant="secondary" onClick={() => void add()} loading={busy} disabled={added}>
                    {added ? 'On the list' : 'Add to list'}
                </Button>
            }
        />
    );
}
