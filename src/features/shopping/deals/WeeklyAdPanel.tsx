import { useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExternalLinkIcon, SearchIcon } from '../../../components/icons';
import { Alert, Button, Input, Page, Row, RowList, Spinner, Stat, StatStrip } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { revealRow } from '../../../lib/listReveal';
import { formatCents } from '../money';
import { addShoppingItem, type Store } from '../shoppingApi';
import { adLinks } from './adLinks';
import { FlyersSection } from './FlyersSection';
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

    // The stores the household shops now (Our stores), not every one it has had
    const following = useMemo(() => stores.filter((s) => s.following), [stores]);
    const links = useMemo(
        () => adLinks(following.map((s) => s.name)).filter((l) => l.name !== 'Kroger' || !data?.locationId),
        [following, data?.locationId],
    );
    const krogerStore = following.find((s) => /kroger/i.test(s.name)) ?? stores.find((s) => /kroger/i.test(s.name)) ?? null;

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
        <Page
            eyebrow="Shopping"
            title="Weekly ad"
            purpose={
                data.locationId
                    ? `Everything on sale at ${label} this week. Kroger's printed ad may have a few more.`
                    : 'Choose a Kroger branch under Our stores, and everything on sale there shows up here.'
            }
            actions={
                data.locationId ? (
                    <Button onClick={() => void handleRefresh()} loading={busy}>
                        {run?.ad_run_at && !storeChanged ? 'Refresh' : "Get this week's sales"}
                    </Button>
                ) : undefined
            }
        >
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
            {run?.ad_error && !notice && <Alert tone="info">Last time some searches failed: {run.ad_error}</Alert>}

            <StatStrip>
                <Stat label="On sale" value={data.items.length} hint={data.items.length === 1 ? 'product' : 'products'} />
                <Stat label="Departments" value={counts.size} hint="to browse" />
                <Stat
                    label="Updated"
                    value={updated ? dayFormat.format(updated) : '—'}
                    hint={updated ? clockFormat.format(updated) : 'not fetched yet'}
                />
            </StatStrip>

            {!data.locationId && (
                <p className="section__note">
                    <Link className="link" to="?tab=stores">
                        Choose a Kroger branch
                    </Link>{' '}
                    under Our stores. The ad comes from the first one chosen.
                </p>
            )}

            {data.items.length > 0 && (
                <section className="section" aria-labelledby="ad-items">
                    <div className="section-head">
                        <h2 className="section-head__title" id="ad-items">
                            On sale at Kroger
                        </h2>
                        <span className="section-head__figure">{list.length} shown</span>
                    </div>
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
                        <p className="empty-line">Nothing on sale matches that.</p>
                    ) : (
                        <>
                            <RowList label="On sale at Kroger">
                                {list.slice(0, shown).map((item) => (
                                    <AdRow key={item.id} householdId={householdId} item={item} store={krogerStore} />
                                ))}
                            </RowList>
                            <p className="section__note">
                                Showing {Math.min(shown, list.length)} of {list.length}
                            </p>
                            {shown < list.length && (
                                <div className="section__actions">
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
                <p className="empty-line">No sales were found at your store this time. Try Refresh later.</p>
            )}

            <FlyersSection householdId={householdId} stores={stores} />

            <section className="section" aria-labelledby="ad-links">
                <div className="section-head">
                    <h2 className="section-head__title" id="ad-links">
                        Other stores' ads
                    </h2>
                </div>
                <p className="section__note">Walmart and Aldi don't share their prices with apps like Veldrune, so these open each store's own ad.</p>
                <RowList label="Other stores' ads">
                    {links.map((l) => (
                        <Row
                            key={l.name}
                            title={
                                <a className="link" href={l.url} target="_blank" rel="noopener noreferrer">
                                    {l.name} <ExternalLinkIcon />
                                </a>
                            }
                            meta={l.note ?? undefined}
                        />
                    ))}
                </RowList>
            </section>
        </Page>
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
