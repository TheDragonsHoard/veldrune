import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Row, RowList, Spinner, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { cn } from '../../../lib/cn';
import { formatMonthDay, localDay } from '../../../lib/dates';
import { revealRow } from '../../../lib/listReveal';
import { useMyPersonId } from '../../calendar/calendarApi';
import { useAccess } from '../../members';
import { formatCents } from '../money';
import { tickItem } from '../offlineShopping';
import { addShoppingItem, type Store } from '../shoppingApi';
import { useShopping } from '../useShopping';
import { FlyerDialog } from './FlyerDialog';
import {
    changeText,
    currentOffers,
    dueSoon,
    dueText,
    groupByStore,
    offerDates,
    offerPrice,
    searchOffers,
    sourceLabel,
    type Offer,
} from './offerMath';
import {
    addOfferToList,
    deleteFlyerUpload,
    deleteOffer,
    refreshOffers,
    RETENTION_CHOICES,
    saveOfferSettings,
    useOffers,
    type OfferSettings,
} from './offersApi';
import { PriceHistoryDialog } from './PriceHistoryDialog';
import { TypedOfferDialog } from './TypedOfferDialog';

const TREND_CHOICES = [30, 60, 90, 180, 365];

/**
 * Shopping > Offers (?tab=offers): the household's typed deals, flyers read on
 * the phone and any shared store feed, one tap from the list; the prices that
 * moved; what's usually bought about now; and the list itself, kept compact
 * beside them (owner decision 8: tick and add only).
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
                                    <button type="button" className="ad-chip" aria-pressed={!placeKey} onClick={() => setParam('ostore', null)}>
                                        Every store
                                    </button>
                                    {allGroups.map((g) => (
                                        <button
                                            key={g.key}
                                            type="button"
                                            className="ad-chip"
                                            aria-pressed={placeKey === g.key}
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
                                shownGroups.map((group) => (
                                    <section key={group.key} className="section offer-group" aria-label={group.label}>
                                        <div className="section-head section-head--sub">
                                            <h3 className="section-head__title">{group.label}</h3>
                                            <span className="section-head__figure">
                                                {group.offers.length} {group.offers.length === 1 ? 'deal' : 'deals'}
                                            </span>
                                        </div>
                                        <RowList label={`Deals at ${group.label}`}>
                                            {group.offers.map((offer) => {
                                                const listed =
                                                    onList.has(offer.id) || onListNames.has(offer.product_name.trim().toLowerCase());
                                                return (
                                                    <Row
                                                        key={offer.id}
                                                        ref={revealRow}
                                                        className={cn('offer-row', target === offer.id && 'offer-row--target')}
                                                        title={<span id={`offer-${offer.id}`}>{offer.product_name}</span>}
                                                        meta={`${offerDates(offer, today)} · ${sourceLabel(offer.source)}`}
                                                        figure={<span className="figure">{offerPrice(offer)}</span>}
                                                        actions={
                                                            <>
                                                                <Button
                                                                    size="sm"
                                                                    variant={listed ? 'ghost' : 'secondary'}
                                                                    disabled={listed}
                                                                    loading={busyOffer === offer.id}
                                                                    onClick={() => void add(offer)}
                                                                    aria-label={
                                                                        listed
                                                                            ? `On the list: ${offer.product_name}`
                                                                            : `Add to list: ${offer.product_name}`
                                                                    }
                                                                >
                                                                    {listed ? 'On the list' : 'Add to list'}
                                                                </Button>
                                                                {canRemove(offer) && (
                                                                    <Button
                                                                        size="sm"
                                                                        variant="ghost"
                                                                        onClick={() => void remove(offer)}
                                                                        aria-label={`Remove the deal on ${offer.product_name}`}
                                                                    >
                                                                        Remove
                                                                    </Button>
                                                                )}
                                                            </>
                                                        }
                                                    />
                                                );
                                            })}
                                        </RowList>
                                    </section>
                                ))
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
                                                    {change.real_drop && <span className="pill pill--good">Real drop</span>}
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

/** The list beside the offers: tick and add only. */
function CompactList({
    householdId,
    items,
    loading,
    onChanged,
}: {
    householdId: string;
    items: { id: string; name: string; price: number | null }[];
    loading: boolean;
    onChanged: () => Promise<void>;
}) {
    const [name, setName] = useState('');
    const [error, setError] = useState<string | null>(null);

    async function handleAdd(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) return;
        setError(null);
        try {
            await addShoppingItem({ householdId, name: trimmed, quantity: null, notes: null, storeId: null });
            setName('');
            if (navigator.onLine) await onChanged();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    async function tick(id: string) {
        setError(null);
        try {
            await tickItem(householdId, id, true);
            if (navigator.onLine) await onChanged();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    return (
        <section className="offers-list" aria-labelledby="offers-list-title">
            <h3 className="section-head__title" id="offers-list-title">
                Your list
            </h3>
            {error && <Alert tone="error">{error}</Alert>}
            <form className="offers-list__add" onSubmit={handleAdd}>
                <FormField label="Add to the list" htmlFor="offersListAdd">
                    <Input id="offersListAdd" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
                </FormField>
                <Button type="submit" size="sm" variant="secondary">
                    Add
                </Button>
            </form>
            {loading && items.length === 0 ? (
                <Spinner />
            ) : items.length === 0 ? (
                <p className="empty-line">The list is empty.</p>
            ) : (
                <ul className="list-reset offers-list__items">
                    {items.map((item) => (
                        <li key={item.id}>
                            <input
                                id={`offers-tick-${item.id}`}
                                type="checkbox"
                                checked={false}
                                onChange={() => void tick(item.id)}
                            />
                            <label htmlFor={`offers-tick-${item.id}`}>{item.name}</label>
                            {item.price !== null && <span className="figure">{formatCents(item.price)}</span>}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

/** What the household usually buys about now, from its own purchases. */
function DueSoon({
    trends,
    today,
    onList,
    onAdd,
}: {
    trends: ReturnType<typeof dueSoon>;
    today: string;
    onList: Set<string>;
    onAdd: (name: string) => Promise<void>;
}) {
    return (
        <section className="offers-due" aria-labelledby="offers-due-title">
            <h3 className="section-head__title" id="offers-due-title">
                Usually bought about now
            </h3>
            {trends.length === 0 ? (
                <p className="empty-line">
                    Nothing due. Items show here once they've been bought a few times, with how often you buy them.
                </p>
            ) : (
                <ul className="list-reset offers-due__items">
                    {trends.map((trend) => (
                        <li key={trend.item_key}>
                            <span>
                                <strong>{trend.item_name}</strong>
                                <span className="muted">
                                    {' '}
                                    · {dueText(trend.next_likely, today)} · about every {Math.round(trend.average_gap_days)} days
                                </span>
                            </span>
                            {onList.has(trend.item_name.trim().toLowerCase()) ? (
                                <span className="muted">On the list</span>
                            ) : (
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`Add ${trend.item_name} to the list`}
                                    onClick={() => void onAdd(trend.item_name)}
                                >
                                    Add
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

/** The Host's choices: the trend window and how long typed deals and flyers are kept. */
function OfferSettingsForm({
    householdId,
    settings,
    onSaved,
}: {
    householdId: string;
    settings: OfferSettings;
    onSaved: () => void;
}) {
    const [trendDays, setTrendDays] = useState(settings.trend_days);
    const [retention, setRetention] = useState(settings.flyer_retention_days);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await saveOfferSettings(householdId, { trend_days: trendDays, flyer_retention_days: retention });
            await refreshOffers(householdId);
            onSaved();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <details className="offers-settings">
            <summary>Offer settings</summary>
            <form className="stack" onSubmit={handleSubmit}>
                {error && <Alert tone="error">{error}</Alert>}
                <FormField
                    label="Look back for trends"
                    htmlFor="offerTrendDays"
                    hint="How far back Prices that moved and Usually bought about now look."
                >
                    <select
                        id="offerTrendDays"
                        className="input"
                        value={trendDays}
                        onChange={(e) => setTrendDays(Number(e.target.value))}
                    >
                        {TREND_CHOICES.map((d) => (
                            <option key={d} value={d}>
                                {d === 365 ? 'A year' : `${d} days`}
                            </option>
                        ))}
                    </select>
                </FormField>
                <FormField
                    label="Keep typed deals and flyers"
                    htmlFor="offerRetention"
                    hint="How long after a deal ends it stays. Its price stays in the history either way."
                >
                    <select
                        id="offerRetention"
                        className="input"
                        value={retention}
                        onChange={(e) => setRetention(Number(e.target.value))}
                    >
                        {RETENTION_CHOICES.map((d) => (
                            <option key={d} value={d}>
                                {d === 0 ? 'Remove when they end' : `${d} days after they end`}
                            </option>
                        ))}
                    </select>
                </FormField>
                <Button type="submit" size="sm" loading={busy}>
                    Save settings
                </Button>
            </form>
        </details>
    );
}
