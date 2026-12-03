import { useMemo, useState, type FormEvent } from 'react';
import { CloseIcon, ExternalLinkIcon } from '../../../components/icons';
import { Alert, Button, Card, FormField, IconButton, Input, Spinner, Stack } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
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

function formatWhen(iso: string): string {
    return new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function formatDate(iso: string): string {
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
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

    return (
        <Stack gap="lg">
            <Card elevated>
                <Stack gap="md">
                    <header className="page-heading">
                        <p className="eyebrow">Save on what you buy</p>
                        <h2>Deals</h2>
                        <p className="muted">
                            Sales on your list, {usualCount === 1 ? 'the thing' : `the ${usualCount} things`} you buy most, and anything you pin. Checked every
                            morning; you'll get one notification a day when something's on sale.
                        </p>
                    </header>
                    <div className="deals-toolbar">
                        <p className="muted deals-toolbar__when">
                            {data.run?.last_run_at ? `Last checked ${formatWhen(data.run.last_run_at)}` : 'Not checked yet'}
                        </p>
                        <Button onClick={() => void handleCheck()} loading={checking} disabled={data.watched.length === 0}>
                            Check now
                        </Button>
                    </div>
                    {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
                    <SourcesSetup householdId={householdId} isHost={isHost} krogerOn={krogerOn} settings={data.settings} />
                </Stack>
            </Card>

            <section className="deals-section" aria-labelledby="deals-on-sale">
                <h3 id="deals-on-sale" className="deals-section__title">
                    On sale now
                </h3>
                {groups.length === 0 ? (
                    <Card>
                        <p className="muted">
                            {data.run?.last_run_at
                                ? 'Nothing you watch is on sale right now.'
                                : 'No deals yet. Press Check now, or wait for the morning check.'}
                        </p>
                    </Card>
                ) : (
                    <ul className="list-reset deals-grid">
                        {groups.map((group) => (
                            <DealCard key={group.itemKey} householdId={householdId} group={group} stores={stores} />
                        ))}
                    </ul>
                )}
            </section>

            {watchedWithHistory.length > 0 && (
                <section className="deals-section" aria-labelledby="deals-cheapest">
                    <h3 id="deals-cheapest" className="deals-section__title">
                        Where it's cheapest for you
                    </h3>
                    <p className="muted">From your own receipts and list prices: the last price at each store you've bought it.</p>
                    <ul className="list-reset deals-cheapest">
                        {watchedWithHistory.map((w) => {
                            const prices = cheapest.get(w.item_key)!;
                            return (
                                <li key={w.item_key} className="deals-cheapest__row">
                                    <span className="deals-cheapest__name">{tidyName(w.item_name)}</span>
                                    <span className="deals-cheapest__stores">
                                        {prices.map((p, i) => (
                                            <span key={p.storeId} className={i === 0 ? 'deals-cheapest__best' : 'muted'}>
                                                {p.storeName} {formatCents(p.cents)}
                                                {i < prices.length - 1 ? ' · ' : ''}
                                            </span>
                                        ))}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}

            <Watching householdId={householdId} watches={data.watches} listCount={listCount} usualCount={usualCount} />
        </Stack>
    );
}

interface DealCardProps {
    householdId: string;
    group: DealGroup;
    stores: Store[];
}

function DealCard({ householdId, group, stores }: DealCardProps) {
    const [busy, setBusy] = useState(false);
    const [added, setAdded] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const best = group.deals[0];
    // The household's own store with that name, so the item lands under it on the list
    const store = stores.find((s) => best.store_label?.toLowerCase().startsWith(s.name.toLowerCase()));

    async function addToList() {
        setBusy(true);
        setError(null);
        try {
            await addShoppingItem({
                householdId,
                name: tidyName(group.itemName),
                quantity: null,
                notes: `On sale: ${formatCents(best.sale_cents)}${best.store_label ? ` at ${best.store_label}` : ''}`,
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
        <li className="deal-card">
            <div className="deal-card__head">
                <h4>{tidyName(group.itemName)}</h4>
                <span className="deal-card__reason">{REASON_TEXT[group.reason]}</span>
            </div>
            <ul className="list-reset deal-card__offers">
                {group.deals.map((d) => {
                    const off = percentOff(d);
                    return (
                        <li key={d.id} className="deal-offer">
                            <span className="deal-offer__price">
                                <strong>{formatCents(d.sale_cents)}</strong>
                                {d.regular_cents && <s className="muted">{formatCents(d.regular_cents)}</s>}
                                {off !== null && <span className="deal-offer__off">{off}% off</span>}
                            </span>
                            <span className="deal-offer__product">
                                {[d.brand && !d.product_name.startsWith(d.brand) ? d.brand : null, d.product_name, d.size].filter(Boolean).join(' · ')}
                            </span>
                            <span className="muted deal-offer__where">
                                {[d.store_label, SOURCE_TEXT[d.source], d.seen_on ? `seen ${formatDate(d.seen_on)}` : null].filter(Boolean).join(' · ')}
                                {d.link && (
                                    <>
                                        {' · '}
                                        <a className="link" href={d.link} target="_blank" rel="noopener noreferrer">
                                            View <ExternalLinkIcon />
                                        </a>
                                    </>
                                )}
                            </span>
                        </li>
                    );
                })}
            </ul>
            {error && <p className="field__error">{error}</p>}
            {group.reason !== 'list' && (
                <div className="row">
                    <Button size="sm" variant="secondary" onClick={() => void addToList()} loading={busy} disabled={added}>
                        {added ? 'On the list' : 'Add to list'}
                    </Button>
                </div>
            )}
        </li>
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
            {isHost && changing && <KrogerStorePicker householdId={householdId} hasStore={!!store} onDone={() => setChanging(false)} />}
        </div>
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
        <Stack gap="sm">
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
            {found && found.length === 0 && <p className="muted">No Kroger stores near that ZIP code.</p>}
            {found && found.length > 0 && (
                <ul className="list-reset deals-stores" aria-label="Kroger stores">
                    {found.map((s) => (
                        <li key={s.id}>
                            <button type="button" className="meals-match" disabled={busy} onClick={() => void choose(s)}>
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
        </Stack>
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
        <Card>
            <Stack gap="sm">
                <h3 className="deals-section__title">Watching</h3>
                <p className="muted">
                    Always watched: the {listCount} item{listCount === 1 ? '' : 's'} on your list and {usualCount} you buy most. Pin anything else
                    you'd buy on sale.
                </p>
                {watches.length > 0 && (
                    <ul className="list-reset deals-pins">
                        {watches.map((w) => (
                            <li key={w.id} className="deals-pin">
                                <span>{w.name}</span>
                                <IconButton label={`Stop watching ${w.name}`} icon={<CloseIcon />} size="sm" onClick={() => void remove(w.id)} />
                            </li>
                        ))}
                    </ul>
                )}
                <form className="deals-zip" onSubmit={(e) => void add(e)}>
                    <FormField label="Pin an item" htmlFor="dealsPin">
                        <Input id="dealsPin" value={name} maxLength={80} placeholder="Coffee, paper towels…" onChange={(e) => setName(e.target.value)} />
                    </FormField>
                    <Button type="submit" variant="secondary" loading={busy}>
                        Pin
                    </Button>
                </form>
                {error && <p className="field__error">{error}</p>}
            </Stack>
        </Card>
    );
}
