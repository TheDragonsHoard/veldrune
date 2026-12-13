import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Caps, Input, Row, RowList, Spinner, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { formatMonthDay, localDay } from '../../../lib/dates';
import { useMyPersonId } from '../../../lib/myPerson';
import { useAccess } from '../../members';
import { addShoppingItem, type Store } from '../shoppingApi';
import { useShopping } from '../useShopping';
import { FlyerDialog } from './FlyerDialog';
import { changeText, currentOffers, dueSoon, groupByStore, offerPrice, searchOffers, type Offer } from './offerMath';
import { addOfferToList, deleteFlyerUpload, deleteOffer, refreshOffers, useOffers } from './offersApi';
import { OfferGroups } from './OfferGroups';
import { OfferSettingsForm } from './OfferSettingsForm';
import { CompactList, DueSoon } from './OffersAside';
import { PriceHistoryDialog } from './PriceHistoryDialog';
import { TypedOfferDialog } from './TypedOfferDialog';

/**
 * Shopping > Offers (?tab=offers): the household's typed deals, flyers read on
 * the phone and any shared store feed, one tap from the list; the prices that
 * moved; what's usually bought about now; and the list itself, kept compact
 * beside them (owner decision 8: tick and add only).
 *
 * The deal blocks, the aside and the Host's settings have their own files; this
 * file owns the search, the store chip, the actions and the notices.
 */
export function OffersPanel({ householdId, stores }: { householdId: string; stores: Store[] }) {
    const { data, loading, error } = useOffers(householdId);
    const shopping = useShopping(householdId);
    const access = useAccess(householdId);
    const me = useMyPersonId().data ?? null;
    const confirm = useConfirm();
    const [params, setParams] = useSearchParams();
    const [notice, setNotice] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [busyOffer, setBusyOffer] = useState<string | null>(null);
    const [historyFor, setHistoryFor] = useState<{ name: string; returnTo: string } | null>(null);

    const today = localDay();
    const query = params.get('oq') ?? '';
    const placeKey = params.get('ostore');
    const target = params.get('offer');
    const canManage = access.can('manage_content');
    const isHost = access.can('manage_household');

    const openItems = shopping.items.filter((i) => !i.checked_at);
    const tickedItems = shopping.items.filter((i) => i.checked_at);
    const onList = new Set(openItems.map((i) => i.offer_id).filter((id): id is string => Boolean(id)));
    const onListNames = new Set(openItems.map((i) => i.name.trim().toLowerCase()));

    const current = currentOffers(data?.offers ?? [], today);
    const allGroups = groupByStore(current);
    const shownGroups = groupByStore(searchOffers(current, query)).filter((g) => !placeKey || g.key === placeKey);

    // A link to one offer (from a list item) brings it into view once
    useEffect(() => {
        if (!target || !data) return;
        document.getElementById(`offer-${target}`)?.scrollIntoView({ block: 'center' });
    }, [target, data]);

    function setParam(key: string, value: string | null) {
        const copy = new URLSearchParams(params);
        if (value) copy.set(key, value);
        else copy.delete(key);
        setParams(copy, { replace: true });
    }

    async function run(action: () => Promise<string | void>, done?: string) {
        setActionError(null);
        setNotice(null);
        try {
            const message = await action();
            await refreshOffers(householdId);
            setNotice(message || done || null);
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    }

    async function add(offer: Offer) {
        setBusyOffer(offer.id);
        await run(async () => {
            await addOfferToList(householdId, offer.id);
            return `${offer.product_name} is on the list at ${offerPrice(offer)}.`;
        });
        setBusyOffer(null);
    }

    async function remove(offer: Offer) {
        if (!(await confirm(`Remove the deal on ${offer.product_name}? Its price leaves the history too.`))) return;
        await run(() => deleteOffer(householdId, offer.id), `The deal on ${offer.product_name} was removed.`);
    }

    const canRemove = (offer: Offer) => offer.household_id !== null && (offer.created_by === me || canManage);

    return (
        <section className="section shopping-tab" aria-labelledby="offers-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="offers-title">
                        Offers
                    </h2>
                    <p className="muted">
                        Deals you've typed in or read from a flyer, one tap from the list, and the prices that moved.
                    </p>
                </div>
                <div className="row">
                    <TypedOfferDialog householdId={householdId} stores={stores} onSaved={setNotice} />
                    <FlyerDialog householdId={householdId} stores={stores} onSaved={setNotice} />
                </div>
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            {actionError && <Alert tone="error">{actionError}</Alert>}
            {notice && <Alert tone="success">{notice}</Alert>}

            <div className="offers-layout">
                <div className="offers-main">
                    {loading && !data ? (
                        <div className="center">
                            <Spinner size="lg" />
                        </div>
                    ) : current.length === 0 ? (
                        <p className="empty-line">
                            No deals yet. Type one in, or read a flyer with your phone's camera; each saved price also
                            starts the item's price history.
                        </p>
                    ) : (
                        <>
                            <div className="ad-filters">
                                <label className="ad-search">
                                    <span className="muted">Search deals</span>
                                    <Input
                                        type="search"
                                        value={query}
                                        placeholder="Milk, chicken, ALDI…"
                                        onChange={(e) => setParam('oq', e.target.value || null)}
                                    />
                                </label>
                            </div>
                            {allGroups.length > 1 && (
                                <div className="ad-departments" role="group" aria-label="Store">
                                    <button
                                        type="button"
                                        className="ad-chip"
                                        aria-pressed={!placeKey}
                                        aria-label="Every store"
                                        onClick={() => setParam('ostore', null)}
                                    >
                                        Every store
                                    </button>
                                    {allGroups.map((g) => (
                                        <button
                                            key={g.key}
                                            type="button"
                                            className="ad-chip"
                                            aria-pressed={placeKey === g.key}
                                            aria-label={g.label}
                                            onClick={() => setParam('ostore', g.key)}
                                        >
                                            {g.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                            {shownGroups.length === 0 ? (
                                <p className="empty-line">
                                    No deals match {query ? `"${query}"` : 'that store'}.{' '}
                                    <button
                                        type="button"
                                        className="text-button"
                                        onClick={() => setParams(new URLSearchParams({ tab: 'offers' }), { replace: true })}
                                    >
                                        Show every deal
                                    </button>
                                </p>
                            ) : (
                                <OfferGroups
                                    groups={shownGroups}
                                    today={today}
                                    target={target}
                                    onList={onList}
                                    onListNames={onListNames}
                                    busyOffer={busyOffer}
                                    onAdd={(offer) => void add(offer)}
                                    onRemove={(offer) => void remove(offer)}
                                    canRemove={canRemove}
                                />
                            )}
                        </>
                    )}

                    <section className="section" aria-labelledby="offers-moved">
                        <div className="section-head">
                            <h3 className="section-head__title" id="offers-moved">
                                Prices that moved
                            </h3>
                            <span className="section-head__figure">last {data?.settings.trend_days ?? 90} days</span>
                        </div>
                        {(data?.changes.length ?? 0) === 0 ? (
                            <p className="empty-line">
                                No price changes yet. They show here once the same item is seen at a new price, from a deal
                                or from what you paid.
                            </p>
                        ) : (
                            <RowList label="Prices that moved">
                                {data!.changes.slice(0, 8).map((change) => {
                                    const id = `price-moved-${change.observation_id}`;
                                    return (
                                        <Row
                                            key={change.observation_id}
                                            title={
                                                <button
                                                    type="button"
                                                    id={id}
                                                    className="text-button offer-moved__name"
                                                    onClick={() => setHistoryFor({ name: change.product_name, returnTo: id })}
                                                >
                                                    {change.product_name}
                                                </button>
                                            }
                                            meta={`${change.store_name ?? 'A store'} · ${formatMonthDay(change.observed_on)} · ${changeText(change)}`}
                                            figure={
                                                <span className="offer-moved__figure">
                                                    {change.real_drop && (
                                                        <Caps as="span" className="pill pill--good">
                                                            Real drop
                                                        </Caps>
                                                    )}
                                                    <span className="figure">{offerPrice(change)}</span>
                                                </span>
                                            }
                                        />
                                    );
                                })}
                            </RowList>
                        )}
                    </section>

                    {(data?.uploads.length ?? 0) > 0 && (
                        <section className="section" aria-labelledby="offers-flyers">
                            <div className="section-head">
                                <h3 className="section-head__title" id="offers-flyers">
                                    Flyers read
                                </h3>
                            </div>
                            <RowList label="Flyers read">
                                {data!.uploads.map((upload) => (
                                    <Row
                                        key={upload.id}
                                        title={upload.store_label ?? 'A store'}
                                        meta={`${upload.offers_saved} ${upload.offers_saved === 1 ? 'price' : 'prices'}${
                                            upload.valid_to ? ` · until ${formatMonthDay(upload.valid_to)}` : ''
                                        }${upload.storage_path ? ' · photo kept' : ''}`}
                                        actions={
                                            upload.uploaded_by === me || canManage ? (
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    aria-label={`Remove the ${upload.store_label ?? ''} flyer`}
                                                    onClick={async () => {
                                                        if (!(await confirm('Remove this flyer and its deals?'))) return;
                                                        await run(async () => {
                                                            const n = await deleteFlyerUpload(
                                                                householdId,
                                                                upload.id,
                                                                upload.storage_path,
                                                            );
                                                            return `The flyer and its ${n} ${n === 1 ? 'deal were' : 'deals were'} removed.`;
                                                        });
                                                    }}
                                                >
                                                    Remove
                                                </Button>
                                            ) : undefined
                                        }
                                    />
                                ))}
                            </RowList>
                        </section>
                    )}

                    {isHost && data && (
                        <OfferSettingsForm
                            householdId={householdId}
                            settings={data.settings}
                            onSaved={() => setNotice('Offer settings saved.')}
                        />
                    )}
                </div>

                <aside className="offers-aside" aria-label="Your list and what's due">
                    <CompactList
                        householdId={householdId}
                        items={openItems.map((i) => ({ id: i.id, name: i.name, price: i.price_cents }))}
                        checked={tickedItems.map((i) => ({ id: i.id, name: i.name, price: i.price_cents }))}
                        loading={shopping.loading}
                        onChanged={shopping.refresh}
                    />
                    <DueSoon
                        trends={dueSoon(data?.trends ?? [], today)}
                        today={today}
                        onList={onListNames}
                        onAdd={(name) =>
                            run(async () => {
                                await addShoppingItem({ householdId, name, quantity: null, notes: null, storeId: null });
                                return `${name} added to the list.`;
                            })
                        }
                    />
                </aside>
            </div>

            {historyFor && (
                <PriceHistoryDialog
                    householdId={householdId}
                    itemName={historyFor.name}
                    open
                    onOpenChange={(open) => !open && setHistoryFor(null)}
                    returnFocusTo={historyFor.returnTo}
                />
            )}
        </section>
    );
}
