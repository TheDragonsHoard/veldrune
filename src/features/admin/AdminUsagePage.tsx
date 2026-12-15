import { useSearchParams } from 'react-router-dom';
import { Alert, FormField, Page, Select, Spinner } from '../../components/ui';
import { useAsyncData } from '../../lib/useAsyncData';
import { AdminHiddenNote } from './AdminHiddenNote';
import {
    ActivityChart,
    ActivityTable,
    ChartCard,
    FeatureWeekChart,
    FeatureWeekTable,
    LabelledBars,
    LabelledTable,
    RetentionTable,
} from './AdminCharts';
import { fetchAdminUsage } from './adminInsightsApi';
import {
    USAGE_WEEKS,
    activityRows,
    featureChoices,
    featureWeekSeries,
    formatCount,
    parseWeeks,
    retentionGrid,
    screenRows,
} from './adminMath';

/**
 * How Veldrune is used over time (stage3b_admin_gaps): feature use by week,
 * screens opened, weekly active households, growth and retention. Every number
 * is a count over households or a screen name and a day; no person or household
 * is ever named here, and a group under 10 households is left out by the database.
 */
export function AdminUsagePage() {
    const [params, setParams] = useSearchParams();
    const weeks = parseWeeks(params.get('weeks'));

    const usage = useAsyncData(['admin-usage', weeks], () => fetchAdminUsage(weeks), undefined, { staleTime: 60_000 });

    function setParam(key: string, value: string) {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true });
    }

    const data = usage.data;
    const choices = data ? featureChoices(data.features) : [];
    const asked = params.get('feature') ?? '';
    const feature = choices.some((choice) => choice.feature === asked) ? asked : (choices[0]?.feature ?? '');
    const featureLabel = choices.find((choice) => choice.feature === feature)?.label ?? '';
    const series = data ? featureWeekSeries(data.features, feature) : [];
    const activity = data ? activityRows(data.activity) : [];
    const screens = data ? screenRows(data.screens) : [];
    const grid = data ? retentionGrid(data.retention) : { columns: 0, lines: [] };
    const latest = activity[activity.length - 1];

    return (
        <Page
            eyebrow="Admin"
            title="Usage"
            purpose="What people use, week by week, counted over households and never about one."
            frame="wide"
        >
            <div className="admin-filters">
                <FormField label="Weeks" htmlFor="admin-usage-weeks">
                    <Select id="admin-usage-weeks" value={String(weeks)} onChange={(e) => setParam('weeks', e.target.value)}>
                        {USAGE_WEEKS.map((n) => (
                            <option key={n} value={n}>
                                Last {n} weeks
                            </option>
                        ))}
                    </Select>
                </FormField>
            </div>

            {usage.error && <Alert tone="error">{usage.error}</Alert>}
            {usage.loading && !data && <Spinner size="lg" />}

            {data && (
                <div className="admin-charts">
                    <ChartCard
                        title="Households week by week"
                        note={
                            latest
                                ? `Households that opened Veldrune each week, new households, and all households so far. This week: ${formatCount(latest.active)} active of ${formatCount(latest.households)}, from ${formatCount(latest.users)} accounts.`
                                : 'Households that opened Veldrune each week, new households, and all households so far.'
                        }
                        wide
                        empty={activity.length === 0}
                        emptyText="No weeks to show yet."
                        table={<ActivityTable rows={activity} />}
                    >
                        <ActivityChart rows={activity} />
                    </ChartCard>

                    <ChartCard
                        title="A feature week by week"
                        note="Records added each week, and how many households added them. A week where fewer than 10 households used the feature is left out."
                        wide
                        empty={choices.length === 0}
                        emptyText="No feature has had 10 or more households in a week yet."
                        table={<FeatureWeekTable rows={series} />}
                    >
                        <div className="admin-filters">
                            <FormField label="Feature" htmlFor="admin-usage-feature">
                                <Select
                                    id="admin-usage-feature"
                                    value={feature}
                                    onChange={(e) => setParam('feature', e.target.value)}
                                >
                                    {choices.map((choice) => (
                                        <option key={choice.feature} value={choice.feature}>
                                            {choice.label}
                                        </option>
                                    ))}
                                </Select>
                            </FormField>
                        </div>
                        <h3 className="admin-chart__subtitle">{featureLabel}</h3>
                        <FeatureWeekChart rows={series} />
                    </ChartCard>

                    <ChartCard
                        title="Screens opened"
                        note="How often each screen was opened in the chosen weeks. Only the screen's pattern and the day are kept: no account, household or record id."
                        empty={screens.length === 0}
                        emptyText="No screens counted yet. Counting starts once the new version is live."
                        table={<LabelledTable rows={screens} label="Screen" name="Opens" />}
                    >
                        <LabelledBars rows={screens} name="Opens" />
                    </ChartCard>

                    <ChartCard
                        title="Do households come back?"
                        note="Households grouped by the week they started, and the share of them active in each week after. A starting week with fewer than 10 households is left out."
                        wide
                        empty={grid.lines.length === 0}
                        emptyText="No starting week has 10 or more households yet."
                    >
                        <RetentionTable grid={grid} />
                    </ChartCard>
                </div>
            )}

            <AdminHiddenNote />
        </Page>
    );
}
