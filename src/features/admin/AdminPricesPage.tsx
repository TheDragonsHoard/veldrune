import { useSearchParams } from 'react-router-dom';
import { Alert, Ledger, Page, Spinner, Stat, StatStrip } from '../../components/ui';
import { formatMomentDateTime, formatMonthDay, formatMonthDayYear } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { formatCents } from '../shopping/money';
import { offerPrice, sourceLabel } from '../shopping/offers/offerMath';
import { AdminActionForm } from './AdminActionForm';
import { ChartCard, LabelledBars } from './AdminCharts';
import { AdminDownloads } from './AdminDownloads';
import { AdminHiddenNote } from './AdminHiddenNote';
import { adminReviewPrice, fetchAdminPrices, fetchAdminPriceTrends, fetchAdminStoreUsage } from './adminPricesApi';
import {
    PRICE_DAY_CHOICES,
    WEEK_CHOICES,
    heldText,
    jobLabel,
    kindTotals,
    latestWeek,
    readPriceDays,
    readWeeks,
    runSummary,
    runTook,
    storeNames,
    storeTotals,
    storeWeekTable,
    trendReach,
    trendText,
    weeksOf,
} from './adminPricesMath';
import { formatCount } from './adminMath';

/** How many trends the table lists; the rest are a count. */
const TRENDS_SHOWN = 50;

const SMALL_GROUPS = 'Groups covering fewer than 10 households are hidden.';

/**
 * /admin/prices (store_usage_phase85, Dec 11, 2026): store prices, prices held
 * for review, where households shop, and the jobs that keep it all. Every
 * figure is a total from a database function that left out each group under the
 * 10-household minimum before answering, so nothing on this page can describe
 * one household. Shared feeds and uploaded flyers belong to no household and
 * are shown as they are.
 */
export function AdminPricesPage() {
    const [params, setParams] = useSearchParams();
    const weeks = readWeeks(params.get('weeks'));
    const priceDays = readPriceDays(params.get('pdays'));

    const prices = useAsyncData(['admin-prices'], fetchAdminPrices);
    const usage = useAsyncData(['admin-store-usage', weeks], () => fetchAdminStoreUsage(weeks), undefined, {
        staleTime: 60_000,
    });
    const trends = useAsyncData(['admin-price-trends', priceDays], () => fetchAdminPriceTrends(priceDays), undefined, {
        staleTime: 60_000,
    });

    function setParam(key: string, value: string | null) {
        const next = new URLSearchParams(params);
        if (value === null) next.delete(key);
        else next.set(key, value);
        setParams(next, { replace: true });
    }

    const usageRows = usage.data ?? [];
    const week = latestWeek(usageRows);
    const stores = storeNames(usageRows);
    const chosenStore = stores.includes(params.get('ustore') ?? '') ? params.get('ustore') : (stores[0] ?? null);
    const byStore = storeTotals(usageRows, week);
    const kinds = kindTotals(usageRows, chosenStore);
    const status = prices.data?.status ?? null;

    return (
        <Page
            eyebrow="Admin"
            title="Prices"
            purpose="Store prices, prices held for review, where households shop, the jobs behind them, and downloads. Totals only."
            frame="wide"
        >
            {prices.error && <Alert tone="error">{prices.error}</Alert>}
            {prices.loading && !prices.data && <Spinner size="lg" />}

            {status && (
                <StatStrip>
                    <Stat label="Prices observed" value={formatCount(status.observations)} hint="An estimate, from the table's statistics" />
                    <Stat label="Held for you" value={status.held_for_admin} hint="Shared feeds and uploaded flyers" />
                    <Stat label="Waiting to process" value={status.waiting + status.rebuilds_waiting} hint="The hourly job takes them" />
                    <Stat label="Smallest group shown" value={`${status.min_households} households`} hint="It can only go up" />
                </StatStrip>
            )}

            <section className="admin-section" aria-labelledby="admin-usage-title">
                <h2 className="admin-section__title" id="admin-usage-title">
                    Where households shop
                </h2>
                <div className="admin-range">
                    <div className="admin-chips" role="group" aria-label="Weeks">
                        {WEEK_CHOICES.map((choice) => (
                            <button
                                key={choice}
                                type="button"
                                className="admin-chip"
                                aria-pressed={weeks === choice}
                                onClick={() => setParam('weeks', String(choice))}
                            >
                                {choice} weeks
                            </button>
                        ))}
                    </div>
                    <p className="muted admin-range__note">
                        Counted each Monday from purchases, for the weeks before. Households whose Host turned the totals off
                        are left out. {SMALL_GROUPS}
                    </p>
                </div>

                {usage.error && <Alert tone="error">{usage.error}</Alert>}
                {usage.loading && !usage.data && <Spinner />}

                {stores.length > 1 && (
                    <div className="admin-chips" role="group" aria-labelledby="admin-usage-store-label">
                        <span className="admin-meta" id="admin-usage-store-label">
                            What they buy at
                        </span>
                        {stores.map((store) => (
                            <button
                                key={store}
                                type="button"
                                className="admin-chip"
                                aria-pressed={store === chosenStore}
                                onClick={() => setParam('ustore', store)}
                            >
                                {store}
                            </button>
                        ))}
                    </div>
                )}
                {usage.data && (
                    <div className="admin-charts">
                        <ChartCard
                            title="Households per store"
                            note={
                                week
                                    ? `How many households bought from each store in the week of ${formatMonthDay(week)}. The table has every week. ${SMALL_GROUPS}`
                                    : SMALL_GROUPS
                            }
                            empty={byStore.length === 0}
                            emptyText="No store has 10 or more households in this window yet."
                            table={<StoreWeekTable rows={usageRows} />}
                        >
                            <LabelledBars rows={byStore} name="Households" />
                        </ChartCard>

                        <ChartCard
                            title="What they buy there"
                            note={
                                chosenStore && kinds.week
                                    ? `Households buying each kind of item at ${chosenStore} in the week of ${formatMonthDay(kinds.week)}. ${SMALL_GROUPS}`
                                    : SMALL_GROUPS
                            }
                            empty={kinds.rows.length === 0}
                            emptyText="No kind of item has 10 or more households at this store yet."
                            table={<LabelledTable rows={kinds.rows} label="Kind of item" caption="Households per kind of item" />}
                        >
                            <LabelledBars rows={kinds.rows} name="Households" />
                        </ChartCard>
                    </div>
                )}
            </section>

            <section className="admin-section" aria-labelledby="admin-trends-title">
                <h2 className="admin-section__title" id="admin-trends-title">
                    Price trends
                </h2>
                <div className="admin-range">
                    <div className="admin-chips" role="group" aria-label="Days">
                        {PRICE_DAY_CHOICES.map((choice) => (
                            <button
                                key={choice}
                                type="button"
                                className="admin-chip"
                                aria-pressed={priceDays === choice}
                                onClick={() => setParam('pdays', String(choice))}
                            >
                                {choice === 365 ? 'A year' : `${choice} days`}
                            </button>
                        ))}
                    </div>
                    <p className="muted admin-range__note">
                        First and latest price of each item at each store, biggest moves first. Shared feeds always; households&rsquo;
                        own prices only where 10 or more households bought the item there.
                    </p>
                </div>
                {trends.error && <Alert tone="error">{trends.error}</Alert>}
                {trends.loading && !trends.data && <Spinner />}
                {trends.data && trends.data.length === 0 && <p className="empty-line">No item has two prices in this window yet.</p>}
                {trends.data && trends.data.length > 0 && (
                    <>
                        <Ledger
                            className="admin-data-table"
                            columns={[
                                { key: 'item', label: 'Item' },
                                { key: 'store', label: 'Store' },
                                { key: 'change', label: 'Change' },
                                { key: 'range', label: 'Low to high' },
                                { key: 'drops', label: 'Real drops', numeric: true },
                                { key: 'from', label: 'From' },
                            ]}
                            caption={`Price trends over ${priceDays === 365 ? 'a year' : `${priceDays} days`}`}
                        >
                            {trends.data.slice(0, TRENDS_SHOWN).map((trend) => (
                                <tr key={`${trend.store_name}-${trend.item_key}-${trend.unit}`}>
                                    <th scope="row">
                                        {trend.item_key}
                                        {trend.unit !== 'each' && <span className="muted"> / {trend.unit}</span>}
                                    </th>
                                    <td data-label="Store">{trend.store_name ?? 'No store named'}</td>
                                    <td data-label="Change">{trendText(trend)}</td>
                                    <td data-label="Low to high">
                                        {formatCents(trend.low_cents)} to {formatCents(trend.high_cents)}
                                    </td>
                                    <td className="ledger__num" data-label="Real drops">
                                        {trend.real_drops}
                                    </td>
                                    <td data-label="From">
                                        {trendReach(trend)} · {trend.observations} prices
                                    </td>
                                </tr>
                            ))}
                        </Ledger>
                        {trends.data.length > TRENDS_SHOWN && (
                            <p className="admin-meta">
                                Showing the {TRENDS_SHOWN} biggest moves of {trends.data.length}.
                            </p>
                        )}
                    </>
                )}
            </section>

            {prices.data && (
                <>
                    <section className="admin-section" aria-labelledby="admin-held-title">
                        <h2 className="admin-section__title" id="admin-held-title">
                            Held prices
                        </h2>
                        <p className="admin-meta">
                            Shared feed and flyer prices that moved more than {status?.hold_change_percent ?? 60}% within{' '}
                            {status?.hold_window_days ?? 30} days. They stay out of every history until you keep them; a
                            household reviews its own.
                        </p>
                        {prices.data.held.length === 0 ? (
                            <p className="empty-line">Nothing is waiting for review.</p>
                        ) : (
                            <ul className="admin-list">
                                {prices.data.held.map((price) => (
                                    <li key={price.observation_id} className="admin-card">
                                        <div className="admin-card__head">
                                            <div>
                                                <h3 className="admin-card__title">
                                                    {price.product_name} · {offerPrice(price)}
                                                </h3>
                                                <p className="admin-card__sub">
                                                    {price.store_name ?? 'No store named'} · {sourceLabel(price.source)} ·{' '}
                                                    {formatMonthDayYear(price.observed_on)}
                                                </p>
                                            </div>
                                            <div className="admin-badges">
                                                <span className="admin-badge admin-badge--bad">{heldText(price)}</span>
                                            </div>
                                        </div>
                                        <div className="admin-actions">
                                            <AdminActionForm
                                                label="Keep this price"
                                                confirmLabel="Keep it"
                                                description="It joins the history within the hour."
                                                onRun={async (reason) => {
                                                    await adminReviewPrice(price, 'ok', reason);
                                                    await prices.refresh();
                                                }}
                                            />
                                            <AdminActionForm
                                                label="Reject this price"
                                                confirmLabel="Reject it"
                                                danger
                                                description="It stays out of every history. The record is kept."
                                                onRun={async (reason) => {
                                                    await adminReviewPrice(price, 'rejected', reason);
                                                    await prices.refresh();
                                                }}
                                            />
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    <section className="admin-section" aria-labelledby="admin-sources-title">
                        <h2 className="admin-section__title" id="admin-sources-title">
                            Sources
                        </h2>
                        {prices.data.sources.length === 0 ? (
                            <p className="empty-line">No source has run yet.</p>
                        ) : (
                            <Ledger
                                className="admin-data-table"
                                columns={[
                                    { key: 'source', label: 'Source' },
                                    { key: 'last', label: 'Last run' },
                                    { key: 'runs', label: 'Runs, 7 days', numeric: true },
                                    { key: 'failed', label: 'Failed, 7 days', numeric: true },
                                    { key: 'households', label: 'Households, 7 days' },
                                    { key: 'live', label: 'Live offers', numeric: true },
                                ]}
                                caption="Where offers come from"
                            >
                                {prices.data.sources.map((source) => (
                                    <tr key={source.source}>
                                        <th scope="row">{sourceLabel(source.source)}</th>
                                        <td data-label="Last run">
                                            {source.suppressed
                                                ? 'Under 10 households'
                                                : source.last_run_at
                                                  ? `${formatMomentDateTime(source.last_run_at)}${source.last_offers_found !== null ? ` · ${source.last_offers_found} found` : ''}`
                                                  : 'No shared run'}
                                            {source.last_error && <span className="admin-error__text"> {source.last_error}</span>}
                                        </td>
                                        <td className="ledger__num" data-label="Runs, 7 days">
                                            {source.runs_7d}
                                        </td>
                                        <td className="ledger__num" data-label="Failed, 7 days">
                                            {source.failed_7d}
                                        </td>
                                        <td data-label="Households, 7 days">
                                            {source.households_7d === null ? 'Under 10, or shared only' : source.households_7d}
                                        </td>
                                        <td className="ledger__num" data-label="Live offers">
                                            {source.offers_current}
                                        </td>
                                    </tr>
                                ))}
                            </Ledger>
                        )}
                    </section>

                    <section className="admin-section" aria-labelledby="admin-runs-title">
                        <h2 className="admin-section__title" id="admin-runs-title">
                            Job runs
                        </h2>
                        {prices.data.runs.length === 0 ? (
                            <p className="empty-line">No job has run yet.</p>
                        ) : (
                            <Ledger
                                className="admin-data-table"
                                columns={[
                                    { key: 'job', label: 'Job' },
                                    { key: 'started', label: 'Started' },
                                    { key: 'took', label: 'Took' },
                                    { key: 'result', label: 'Result' },
                                ]}
                                caption="The latest analytics job runs"
                            >
                                {prices.data.runs.map((run) => (
                                    <tr key={run.id}>
                                        <th scope="row">{jobLabel(run.job)}</th>
                                        <td data-label="Started">{formatMomentDateTime(run.started_at)}</td>
                                        <td data-label="Took">{runTook(run) ?? 'Still running'}</td>
                                        <td data-label="Result">
                                            {run.error ? <span className="admin-error__text">{run.error}</span> : runSummary(run)}
                                        </td>
                                    </tr>
                                ))}
                            </Ledger>
                        )}
                    </section>
                </>
            )}

            {prices.data && <AdminDownloads />}

            <AdminHiddenNote />
        </Page>
    );
}

/** Each store's households week by week, for the first chart's table. */
function StoreWeekTable({ rows }: { rows: Parameters<typeof storeWeekTable>[0] }) {
    const weeks = weeksOf(rows);
    const table = storeWeekTable(rows);
    return (
        <Ledger
            className="admin-data-table"
            columns={[
                { key: 'store', label: 'Store' },
                ...weeks.map((week) => ({ key: week, label: formatMonthDay(week), numeric: true })),
            ]}
            caption="Households per store, week by week (a dash is a group under 10 households)"
        >
            {table.map((row) => (
                <tr key={row.store}>
                    <th scope="row">{row.store}</th>
                    {row.weeks.map((value, index) => (
                        <td key={weeks[index]} className="ledger__num" data-label={formatMonthDay(weeks[index])}>
                            {value ?? '–'}
                        </td>
                    ))}
                </tr>
            ))}
        </Ledger>
    );
}

function LabelledTable({ rows, label, caption }: { rows: { label: string; value: number }[]; label: string; caption: string }) {
    return (
        <Ledger
            className="admin-data-table"
            columns={[
                { key: 'label', label },
                { key: 'value', label: 'Households', numeric: true },
            ]}
            caption={caption}
        >
            {rows.map((row) => (
                <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td className="ledger__num" data-label="Households">
                        {row.value}
                    </td>
                </tr>
            ))}
        </Ledger>
    );
}
