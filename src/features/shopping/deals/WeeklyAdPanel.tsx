import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExternalLinkIcon, SearchIcon } from '../../../components/icons';
import { Alert, Button, Card, Input, Spinner, Stack } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { revealRow } from '../../../lib/listReveal';
import { formatCents } from '../money';
import { addShoppingItem, type Store } from '../shoppingApi';
import { adLinks } from './adLinks';
import { FlyersSection } from './FlyersSection';
import { AD_DEPARTMENTS, refreshWeeklyAd, useWeeklyAd, type AdItem } from './weeklyAdApi';

/** Cards shown at first, and how many more each "Show more" adds. */
const PAGE = 48;

type Sort = 'off' | 'price' | 'name';
const SORTS: { key: Sort; label: string }[] = [
    { key: 'off', label: 'Biggest savings' },
    { key: 'price', label: 'Lowest price' },
    { key: 'name', label: 'Name' },
];

function formatWhen(iso: string): string {
    return new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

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
    const [params, setParams] = useSearchParams();
    const department = params.get('dept');
    const query = params.get('adq') ?? '';
    const sort: Sort = SORTS.find((s) => s.key === params.get('adsort'))?.key ?? 'off';
    const [shown, setShown] = useState(PAGE);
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
        setShown(PAGE);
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

    const links = useMemo(() => adLinks(stores.map((s) => s.name)).filter((l) => l.name !== 'Kroger' || !data?.locationId), [stores, data?.locationId]);
    const krogerStore = stores.find((s) => /kroger/i.test(s.name)) ?? null;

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

    return (
        <Stack gap="lg">
            <Card elevated>
                <Stack gap="md">
                    <header className="page-heading">
                        <p className="eyebrow">This week's sales</p>
                        <h2>Weekly ad</h2>
                        <p className="muted">
                            {data.locationId
                                ? `Everything on sale at ${label}, found by looking through about 90 kinds of groceries at your store. Kroger's printed ad may have a few more.`
                                : "Choose your Kroger store on the Deals tab, and everything on sale there shows up here."}
                        </p>
                    </header>
                    {data.locationId ? (
                        <div className="deals-toolbar">
                            <p className="muted deals-toolbar__when">
                                {run?.ad_run_at ? `Updated ${formatWhen(run.ad_run_at)}` : 'Not fetched yet'}
                                {storeChanged ? ' · for your previous store' : ''}
                            </p>
                            <Button onClick={() => void handleRefresh()} loading={busy}>
                                {run?.ad_run_at && !storeChanged ? 'Refresh' : "Get this week's sales"}
                            </Button>
                        </div>
                    ) : (
                        <p>
                            <Link className="link" to="?tab=deals">
                                Go to Deals
                            </Link>
                        </p>
                    )}
                    {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
                    {run?.ad_error && !notice && <p className="muted ad-error">Last time some searches failed: {run.ad_error}</p>}
                </Stack>
            </Card>

            {data.items.length > 0 && (
                <section className="deals-section" aria-labelledby="ad-items">
                    <h3 id="ad-items" className="deals-section__title">
                        On sale at Kroger
                    </h3>
                    <div className="ad-filters">
                        <label className="ad-search">
                            <SearchIcon />
                            <Input
                                type="search"
                                aria-label="Search the weekly ad"
                                placeholder="Search the ad"
                                defaultValue={query}
                                onChange={(e) => setParam('adq', e.target.value.trim() || null)}
                            />
                        </label>
                        <label className="ad-sort">
                            <span className="muted">Sort</span>
                            <select className="input" value={sort} onChange={(e) => setParam('adsort', e.target.value === 'off' ? null : e.target.value)}>
                                {SORTS.map((s) => (
                                    <option key={s.key} value={s.key}>
                                        {s.label}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>
                    <div className="ad-departments" role="group" aria-label="Department">
                        <button type="button" className="ad-chip" aria-pressed={!department} onClick={() => setParam('dept', null)}>
                            All {data.items.length}
                        </button>
                        {AD_DEPARTMENTS.filter((d) => counts.has(d)).map((d) => (
                            <button key={d} type="button" className="ad-chip" aria-pressed={department === d} onClick={() => setParam('dept', department === d ? null : d)}>
                                {d} {counts.get(d)}
                            </button>
                        ))}
                    </div>
                    {list.length === 0 ? (
                        <Card>
                            <p className="muted">Nothing on sale matches that.</p>
                        </Card>
                    ) : (
                        <>
                            <ul className="list-reset ad-grid">
                                {list.slice(0, shown).map((item) => (
                                    <AdCard key={item.id} householdId={householdId} item={item} store={krogerStore} />
                                ))}
                            </ul>
                            <p className="muted ad-count">
                                Showing {Math.min(shown, list.length)} of {list.length}
                            </p>
                            {shown < list.length && (
                                <div className="center">
                                    <Button variant="secondary" onClick={() => setShown((n) => n + PAGE)}>
                                        Show more
                                    </Button>
                                </div>
                            )}
                        </>
                    )}
                </section>
            )}

            {data.locationId && run?.ad_run_at && data.items.length === 0 && (
                <Card>
                    <p className="muted">No sales were found at your store this time. Try Refresh later.</p>
                </Card>
            )}

            <FlyersSection householdId={householdId} stores={stores} />

            <section className="deals-section" aria-labelledby="ad-links">
                <h3 id="ad-links" className="deals-section__title">
                    Other stores' ads
                </h3>
                <p className="muted">Walmart and Aldi don't share their prices with apps like Veldrune, so these open each store's own ad.</p>
                <ul className="list-reset ad-links">
                    {links.map((l) => (
                        <li key={l.name}>
                            <a className="ad-link" href={l.url} target="_blank" rel="noopener noreferrer">
                                <span className="ad-link__name">
                                    {l.name} <ExternalLinkIcon />
                                </span>
                                {l.note && <span className="muted ad-link__note">{l.note}</span>}
                            </a>
                        </li>
                    ))}
                </ul>
            </section>
        </Stack>
    );
}

function AdCard({ householdId, item, store }: { householdId: string; item: AdItem; store: Store | null }) {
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

    return (
        <li className="ad-card" ref={revealRow}>
            {item.image_url ? (
                <img className="ad-card__photo" src={item.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" />
            ) : (
                <span className="ad-card__photo ad-card__photo--empty" aria-hidden="true" />
            )}
            <span className="ad-card__price">
                <strong>{formatCents(item.sale_cents)}</strong>
                <s className="muted">{formatCents(item.regular_cents)}</s>
                <span className="deal-offer__off">{offOf(item)}% off</span>
            </span>
            <span className="ad-card__name">{item.name}</span>
            {item.size && <span className="muted ad-card__size">{item.size}</span>}
            {error && <span className="field__error">{error}</span>}
            <span className="ad-card__actions">
                <Button size="sm" variant="secondary" onClick={() => void add()} loading={busy} disabled={added}>
                    {added ? 'On the list' : 'Add to list'}
                </Button>
                {item.link && (
                    <a className="link ad-card__view" href={item.link} target="_blank" rel="noopener noreferrer">
                        View <ExternalLinkIcon />
                    </a>
                )}
            </span>
        </li>
    );
}
