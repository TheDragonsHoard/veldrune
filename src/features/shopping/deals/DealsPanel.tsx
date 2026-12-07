import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { CloseIcon, ExternalLinkIcon } from '../../../components/icons';
import {
    Alert,
    Button,
    FormField,
    IconButton,
    Input,
    Page,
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
import { formatCents } from '../money';
import { addShoppingItem, type Store } from '../shoppingApi';
import { cheapestStores, groupDeals, percentOff, tidyName, type Deal, type DealGroup, type DealReason } from './dealMath';
import {
    checkDealsNow,
    findKrogerStores,
    pinItem,
    refreshDeals,
    setDealStore,
    unpinItem,
    useDealSources,
    useDeals,
    type DealSettings,
    type KrogerStore,
} from './dealsApi';

const REASON_TEXT: Record<DealReason, string> = {
    list: 'On your list',
    pinned: 'Watching',
    usual: 'You buy this often',
};

const SOURCE_TEXT: Record<Deal['source'], string> = {
    kroger: 'Kroger weekly price',
    open_prices: 'Reported on Open Prices',
    provider: 'Weekly ad',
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
    stores: Store[];
}

/**
 * Shopping > Deals (owner, Dec 3, 2026): sales on what's on the list, what the
 * household buys most and anything pinned, from free sources (Kroger's API at
 * the chosen store, and Open Prices), plus where each item has been cheapest
 * in the household's own receipts and prices. Checked every morning, with one
 * notification a day when something is on sale.
 */
export function DealsPanel({ householdId, stores }: DealsPanelProps) {
    const { data, loading, error } = useDeals(householdId);
    const sources = useDealSources();
    const access = useAccess(householdId);
    const isHost = access.can('manage_household');
    const [checking, setChecking] = useState(false);
    const [notice, setNotice] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);

    const groups = useMemo(() => groupDeals(data?.deals ?? []), [data?.deals]);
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
    const usualCount = data.watched.filter((w) => w.reason === 'usual').length;
    const listCount = data.watched.filter((w) => w.reason === 'list').length;
    const watchedWithHistory = data.watched.filter((w) => cheapest.has(w.item_key));
    const lastRun = data.run?.last_run_at ? new Date(data.run.last_run_at) : null;

    return (
        <Page
            eyebrow="Shopping"
            title="Deals"
            purpose={`Sales on your list, the ${usualCount === 1 ? 'thing' : `${usualCount} things`} you buy most, and anything you pin. Checked every morning.`}
            actions={
                <Button onClick={() => void handleCheck()} loading={checking} disabled={data.watched.length === 0}>
                    Check now
                </Button>
            }
        >
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            <StatStrip>
                <Stat label="On sale" value={groups.length} hint={groups.length === 1 ? 'item' : 'items'} />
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

            <SourcesSetup householdId={householdId} isHost={isHost} krogerOn={krogerOn} settings={data.settings} />

            <section className="section" aria-labelledby="deals-on-sale">
                <div className="section-head">
                    <h2 className="section-head__title" id="deals-on-sale">
                        On sale now
                    </h2>
                    <span className="section-head__figure">{groups.length > 0 ? `${groups.length} watched` : 'all quiet'}</span>
                </div>
                {groups.length === 0 ? (
                    <p className="empty-line">
                        {data.run?.last_run_at
                            ? 'Nothing you watch is on sale right now.'
                            : 'No deals yet. Check now, or wait for the morning check.'}
                    </p>
                ) : (
                    <RowList label="On sale now">
                        {groups.map((group) =>
                            group.deals.map((deal) => (
                                <DealRow
                                    key={deal.id}
                                    householdId={householdId}
                                    group={group}
                                    deal={deal}
                                    stores={stores}
                                />
                            )),
                        )}
                    </RowList>
                )}
            </section>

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
                            return (
                                <Row
                                    key={w.item_key}
                                    title={tidyName(w.item_name)}
                                    meta={rest.length > 0 ? `${rest.map((p) => `${p.storeName} ${formatCents(p.cents)}`).join(' · ')}` : 'bought at one store'}
                                    figure={formatCents(best.cents)}
                                />
                            );
                        })}
                    </RowList>
                </section>
            )}

            <Watching householdId={householdId} watches={data.watches} listCount={listCount} usualCount={usualCount} />
        </Page>
    );
}

interface DealRowProps {
    householdId: string;
    group: DealGroup;
    deal: Deal;
    stores: Store[];
}

/** One offer, on its own rule: the item, what it is, and what it saves. */
function DealRow({ householdId, group, deal, stores }: DealRowProps) {
    const [busy, setBusy] = useState(false);
    const [added, setAdded] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const off = percentOff(deal);
    // The household's own store with that name, so the item lands under it on the list
    const store = stores.find((s) => deal.store_label?.toLowerCase().startsWith(s.name.toLowerCase()));
    const product = [deal.brand && !deal.product_name.startsWith(deal.brand) ? deal.brand : null, deal.product_name, deal.size]
        .filter(Boolean)
        .join(' · ');

    async function addToList() {
        setBusy(true);
        setError(null);
        try {
            await addShoppingItem({
                householdId,
                name: tidyName(group.itemName),
                quantity: null,
                notes: `On sale: ${formatCents(deal.sale_cents)}${deal.store_label ? ` at ${deal.store_label}` : ''}`,
                storeId: store?.id ?? null,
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
            title={tidyName(group.itemName)}
            meta={
                <>
                    {metaParts([
                        REASON_TEXT[group.reason],
                        product,
                        off !== null ? `${off}% off` : null,
                        deal.store_label,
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
                group.reason !== 'list' ? (
                    <Button size="sm" variant="secondary" onClick={() => void addToList()} loading={busy} disabled={added}>
                        {added ? 'On the list' : 'Add to list'}
                    </Button>
                ) : undefined
            }
        />
    );
}

interface SourcesSetupProps {
    householdId: string;
    isHost: boolean;
    krogerOn: boolean;
    settings: DealSettings | null;
}

/** Kroger: off until its free keys are added; then the Host picks the store. Other stores wait for a paid source. */
function SourcesSetup({ householdId, isHost, krogerOn, settings }: SourcesSetupProps) {
    const [changing, setChanging] = useState(false);

    if (!krogerOn) {
        return (
            <Alert tone="info">
                Kroger sales are off until Kroger's free developer keys are added.
                {isHost
                    ? ' Create an account at developer.kroger.com, register an app for the Products API, and add its client ID and secret to Supabase as KROGER_CLIENT_ID and KROGER_CLIENT_SECRET.'
                    : ' Ask the Host to set it up.'}{' '}
                Meanwhile, Open Prices and your own price history still work. Walmart, Aldi, Dollar General, H.G. Hill and Food Lion have no free
                deals source; they can come later through a paid weekly-ad service.
            </Alert>
        );
    }

    const store = settings?.kroger_location_id ? settings.kroger_store_label ?? 'Chosen' : null;
    return (
        <section className="section" aria-labelledby="deals-sources">
            <div className="section-head">
                <h2 className="section-head__title" id="deals-sources">
                    Where the prices come from
                </h2>
            </div>
            <div className="deals-source">
                <p className="deals-source__text">
                    <strong>Kroger store:</strong> {store ?? 'not chosen yet'}
                    {!store && !isHost && <span className="muted"> (the Host chooses it)</span>}
                </p>
                {isHost && !changing && (
                    <Button size="sm" variant="secondary" onClick={() => setChanging(true)}>
                        {store ? 'Change store' : 'Choose your store'}
                    </Button>
                )}
            </div>
            {isHost && changing && <KrogerStorePicker householdId={householdId} hasStore={!!store} onDone={() => setChanging(false)} />}
        </section>
    );
}

function KrogerStorePicker({ householdId, hasStore, onDone }: { householdId: string; hasStore: boolean; onDone: () => void }) {
    const [zip, setZip] = useState('');
    const [found, setFound] = useState<KrogerStore[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function search(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!/^\d{5}$/.test(zip)) {
            setError('Enter a 5-digit ZIP code.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            setFound(await findKrogerStores(zip));
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function choose(storeChoice: KrogerStore | null) {
        setBusy(true);
        setError(null);
        try {
            await setDealStore(householdId, storeChoice?.id ?? null, storeChoice?.label ?? null);
            await refreshDeals(householdId);
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <div className="section__form">
            <form className="deals-zip" onSubmit={(e) => void search(e)}>
                <FormField label="ZIP code" htmlFor="dealsZip">
                    <Input id="dealsZip" inputMode="numeric" maxLength={5} value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, ''))} />
                </FormField>
                <Button type="submit" variant="secondary" loading={busy}>
                    Find stores
                </Button>
                <Button type="button" variant="ghost" onClick={onDone}>
                    Cancel
                </Button>
            </form>
            {found && found.length === 0 && <p className="empty-line">No Kroger stores near that ZIP code.</p>}
            {found && found.length > 0 && (
                <ul className="list-reset deals-stores" aria-label="Kroger stores">
                    {found.map((s) => (
                        <li key={s.id}>
                            <button type="button" className="text-button" disabled={busy} onClick={() => void choose(s)}>
                                {s.label}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {hasStore && (
                <Button size="sm" variant="ghost" onClick={() => void choose(null)} disabled={busy}>
                    Stop using Kroger
                </Button>
            )}
            {error && <p className="field__error">{error}</p>}
        </div>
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
