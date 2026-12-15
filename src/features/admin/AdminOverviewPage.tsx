import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Page, Spinner, Stat, StatStrip } from '../../components/ui';
import { formatMomentDateTime, formatMonthDayYear } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminHiddenNote } from './AdminHiddenNote';
import {
    FeatureChart,
    FeatureTable,
    GrowthChart,
    GrowthTable,
    IssueCategoryChart,
    IssueCategoryTable,
    IssueStatusChart,
    IssueStatusTable,
    DataUsedTable,
    ChartCard,
} from './AdminCharts';
import { fetchAdminAnalytics, fetchAdminHealthCounts, fetchAdminOverview } from './adminApi';
import {
    RANGES,
    errorWhere,
    featureRows,
    growthIsEmpty,
    growthRows,
    issueBuckets,
    issueCategoryRows,
    parseRange,
    rangeDays,
    rangeSentence,
    tableRows,
} from './adminMath';

/**
 * What a platform admin sees first: the service at a glance and how it is used.
 * Every figure on this page is an aggregate from the database (counts, sums and
 * date buckets); nothing here is a message, an event or a note.
 */
export function AdminOverviewPage() {
    const [params, setParams] = useSearchParams();
    const range = parseRange(params.get('days'));
    const days = rangeDays(range);

    const overview = useAsyncData(['admin-overview'], fetchAdminOverview);
    const analytics = useAsyncData(['admin-analytics', range], () => fetchAdminAnalytics(days), undefined, {
        staleTime: 60_000,
    });
    const health = useAsyncData(['admin-health-counts'], fetchAdminHealthCounts, undefined, { staleTime: 60_000 });

    function chooseRange(key: string) {
        const next = new URLSearchParams(params);
        next.set('days', key);
        setParams(next, { replace: true });
    }

    if (overview.loading && !overview.data) return <Spinner size="lg" />;
    if (overview.error) return <Alert tone="error">{overview.error}</Alert>;
    if (!overview.data) return null;

    const data = overview.data;
    const growth = analytics.data ? growthRows(analytics.data.growth) : [];
    const features = analytics.data ? featureRows(analytics.data.features) : [];
    const issueRows = analytics.data?.issueTrends ?? [];
    const buckets = issueBuckets(issueRows);
    const categories = issueCategoryRows(issueRows);
    const tables = analytics.data ? tableRows(analytics.data.tables) : [];

    return (
        <Page
            eyebrow="Admin"
            title="Overview"
            purpose="The service at a glance, without anyone's private content."
            frame="wide"
        >
            <StatStrip>
                <Stat label="Accounts" value={data.accounts} hint="Everyone with a sign-in" />
                <Stat label="Households" value={data.households} hint="Not archived" />
                <Stat
                    label="Open issues"
                    value={data.open_issues}
                    hint={
                        <Link className="link" to="/admin/issues?status=open">
                            Open the queue
                        </Link>
                    }
                />
                <Stat label="Failed syncs, 24 h" value={data.failed_syncs} hint="Google Calendar" />
            </StatStrip>

            <div className="admin-range">
                <div className="admin-chips" role="group" aria-label="Date range">
                    {RANGES.map((choice) => (
                        <button
                            key={choice.key}
                            type="button"
                            className="admin-chip"
                            aria-pressed={range === choice.key}
                            onClick={() => chooseRange(choice.key)}
                        >
                            {choice.label}
                        </button>
                    ))}
                </div>
                <p className="muted admin-range__note">{rangeSentence(range)}</p>
            </div>

            {analytics.error && <Alert tone="error">{analytics.error}</Alert>}
            {analytics.loading && !analytics.data && <Spinner size="lg" />}

            {analytics.data && (
                <div className="admin-charts">
                    <ChartCard
                        title="Growth"
                        note="Accounts and households in total, the households added each period, and how many people were active. Active people is approximate: only each person's latest visit is kept, so past periods undercount. Usage has exact weekly active households."
                        wide
                        empty={growthIsEmpty(analytics.data.growth)}
                        emptyText="No accounts or activity in this window yet."
                        table={<GrowthTable rows={growth} />}
                    >
                        <GrowthChart rows={growth} />
                    </ChartCard>

                    <ChartCard
                        title="What people use"
                        note="How many records each part of Veldrune holds in this window, and how many households use it. A feature used by fewer than 10 households is hidden."
                        wide
                        empty={features.length === 0}
                        emptyText="No feature has 10 or more households in this window yet."
                        table={<FeatureTable rows={features} />}
                    >
                        <div className="admin-chart__split">
                            <div>
                                <h3 className="admin-chart__subtitle">Records</h3>
                                <FeatureChart rows={features} metric="records" />
                            </div>
                            <div>
                                <h3 className="admin-chart__subtitle">Households using it</h3>
                                <FeatureChart rows={features} metric="households" />
                            </div>
                        </div>
                    </ChartCard>

                    <ChartCard
                        title="Support reports over time"
                        note="Reports filed each period, stacked by whether they are open, being worked on, or resolved."
                        empty={buckets.length === 0}
                        emptyText="No reports in this window."
                        table={<IssueStatusTable buckets={buckets} />}
                    >
                        <IssueStatusChart buckets={buckets} />
                    </ChartCard>

                    <ChartCard
                        title="Support reports by category"
                        note="What reports are about in this window. People pick a category when they report."
                        empty={categories.length === 0}
                        emptyText="No reports in this window."
                        table={<IssueCategoryTable rows={categories} />}
                    >
                        <IssueCategoryChart rows={categories} />
                    </ChartCard>

                    <ChartCard
                        title="What the database holds"
                        note="Each table's size and Postgres's estimate of its rows (updated as the database tidies itself, so a new table can read 0). This is always the whole database, not the chosen window."
                        wide
                    >
                        <DataUsedTable rows={tables} databaseSize={analytics.data.databaseSize} />
                    </ChartCard>
                </div>
            )}

            <section className="admin-section">
                <h2 className="admin-section__title">Health</h2>
                <p className="muted">
                    Totals from the health build. The dashboard never receives a food, a goal, a measurement or an exercise.
                </p>
                {health.data?.people_tracking === undefined ? (
                    <p className="empty-line">Nothing to count yet.</p>
                ) : (
                    <StatStrip>
                        <Stat label="Tracking" value={health.data.people_tracking} hint="People with health settings" />
                        <Stat label="Active goals" value={health.data.goals_active ?? 0} />
                        <Stat label="Households with health" value={health.data.households_with_health ?? 0} />
                        <Stat label="Workouts, 7 days" value={health.data.sessions_7d ?? 0} />
                        <Stat label="Food entries, 7 days" value={health.data.food_entries_7d ?? 0} />
                        <Stat label="Measurements, 7 days" value={health.data.measurements_7d ?? 0} />
                    </StatStrip>
                )}
            </section>

            <section className="admin-section">
                <h2 className="admin-section__title">Recent errors</h2>
                <p className="muted">
                    Crashes in the app and errors in the Edge Functions. Emails, ids, tokens and query strings are
                    stripped before an error is stored; no request body, message or household content is ever sent.{' '}
                    <Link className="link" to="/admin/errors">
                        Triage errors
                    </Link>
                </p>
                {(analytics.data?.errors ?? []).length === 0 ? (
                    <p className="empty-line">Nothing has failed recently.</p>
                ) : (
                    <ul className="admin-list">
                        {(analytics.data?.errors ?? []).map((row) => (
                            <li key={`${row.message}-${row.last_seen}`} className="admin-card admin-card--tight">
                                <div className="admin-card__head">
                                    <p className="admin-error__message">{row.message}</p>
                                    <span className="admin-badge">{row.kind}</span>
                                </div>
                                <p className="admin-meta muted">
                                    {errorWhere(row)} · seen {row.occurrences}{' '}
                                    {row.occurrences === 1 ? 'time' : 'times'} · last{' '}
                                    {formatMomentDateTime(row.last_seen)}
                                </p>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className="admin-section">
                <h2 className="admin-section__title">Recent sign-ups</h2>
                {data.recent_signups.length === 0 ? (
                    <p className="muted">Nobody new in the last 7 days.</p>
                ) : (
                    <ul className="admin-list">
                        {data.recent_signups.map((signup) => (
                            <li key={signup.email} className="admin-row">
                                <span className="admin-row__main">{signup.email}</span>
                                <span className="admin-row__meta muted">
                                    {formatMonthDayYear(signup.created_at)}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className="admin-section">
                <h2 className="admin-section__title">Storage and egress</h2>
                <p className="muted">
                    Supabase measures storage, bandwidth and egress for the project; this dashboard deliberately does not
                    copy those numbers.{' '}
                    <a
                        className="link"
                        href="https://supabase.com/dashboard/project/_/settings/usage"
                        target="_blank"
                        rel="noreferrer"
                    >
                        Open the usage page in Supabase
                    </a>
                    .
                </p>
            </section>

            <AdminHiddenNote />
        </Page>
    );
}
