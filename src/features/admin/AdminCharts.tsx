import { useState, useSyncExternalStore, type ReactNode } from 'react';
import {
    Bar,
    BarChart,
    CartesianGrid,
    ComposedChart,
    Legend,
    Line,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { Ledger } from '../../components/ui';
import {
    formatCount,
    formatBytes,
    type ActivityRow,
    type GrowthRow,
    type IssueBucket,
    type RetentionLine,
} from './adminMath';

/*
  The overview's charts (admin_analytics_phase11). Recharts draws them; every
  colour, font size and line is a token, so light, dark, all twelve palettes and
  the contrast levels work without a second set of chart colours. Each figure
  offers the same numbers as a table, since an SVG is not readable to everyone.
*/

const axisTick = { fill: 'var(--color-ink-3)', fontSize: 12 } as const;

/*
  A phone cannot give a chart four hundred pixels, and squeezing one into what
  it has is what makes the labels crowd. Below the phone width each chart takes
  a shorter, wider shape and a narrower label column, so the plot keeps its
  room; the table behind every chart is untouched.
*/
const narrowQuery = '(max-width: 600px)';

function subscribeNarrow(onChange: () => void) {
    const query = window.matchMedia(narrowQuery);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
}

function useNarrowChart() {
    return useSyncExternalStore(
        subscribeNarrow,
        () => window.matchMedia(narrowQuery).matches,
        () => false,
    );
}
const axisLine = { stroke: 'var(--color-rule)' } as const;

const tooltipStyle = {
    background: 'var(--color-panel)',
    border: '1px solid var(--color-rule)',
    borderRadius: 'var(--radius-md)',
    color: 'var(--color-ink)',
    fontSize: 12,
} as const;

const legendStyle = { fontSize: 12, color: 'var(--color-ink)' } as const;

interface ChartCardProps {
    title: string;
    note: string;
    /** The accessible table, swapped in by "Show as table". Omitted when the card is already a table. */
    table?: ReactNode;
    empty?: boolean;
    emptyText?: string;
    wide?: boolean;
    children: ReactNode;
}

function ChartCard({ title, note, table, empty = false, emptyText, wide = false, children }: ChartCardProps) {
    const [asTable, setAsTable] = useState(false);
    const id = `admin-chart-${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;

    return (
        <figure className={wide ? 'admin-chart admin-chart--wide' : 'admin-chart'} aria-labelledby={`${id}-title`}>
            <div className="admin-chart__head">
                <div>
                    <h2 className="admin-chart__title" id={`${id}-title`}>
                        {title}
                    </h2>
                    <p className="admin-chart__note">{note}</p>
                </div>
                {!empty && table && (
                    <button
                        type="button"
                        className="text-button"
                        aria-controls={`${id}-body`}
                        aria-expanded={asTable}
                        onClick={() => setAsTable((value) => !value)}
                    >
                        {asTable ? 'Show chart' : 'Show as table'}
                    </button>
                )}
            </div>

            <div className="admin-chart__body" id={`${id}-body`}>
                {empty ? <p className="empty-line">{emptyText ?? 'Nothing to chart yet.'}</p> : asTable && table ? table : children}
            </div>
        </figure>
    );
}

/** Cumulative accounts and households, new households, and the people active each bucket. */
export function GrowthChart({ rows }: { rows: GrowthRow[] }) {
    const narrow = useNarrowChart();

    return (
        <ResponsiveContainer width="100%" height={narrow ? 230 : 290}>
            <ComposedChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: narrow ? -6 : -12 }} accessibilityLayer>
                <CartesianGrid stroke="var(--color-rule)" vertical={false} />
                <XAxis
                    dataKey="label"
                    tick={axisTick}
                    tickLine={false}
                    axisLine={axisLine}
                    minTickGap={narrow ? 28 : 16}
                />
                <YAxis
                    yAxisId="totals"
                    tick={axisTick}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    domain={[0, 'auto']}
                    width={narrow ? 30 : 40}
                />
                <YAxis
                    yAxisId="weekly"
                    orientation="right"
                    tick={axisTick}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    domain={[0, 'auto']}
                    width={narrow ? 26 : 36}
                />
                <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'var(--color-ink)' }} />
                {/* Above the plot on a phone, where the legend would otherwise take a third of the height */}
                <Legend
                    wrapperStyle={legendStyle}
                    verticalAlign={narrow ? 'top' : 'bottom'}
                    align={narrow ? 'left' : 'center'}
                />
                <Bar
                    yAxisId="weekly"
                    dataKey="newHouseholds"
                    name="New households"
                    fill="var(--chart-3)"
                    radius={[3, 3, 0, 0]}
                    barSize={12}
                />
                <Line
                    yAxisId="totals"
                    type="monotone"
                    dataKey="accounts"
                    name="Accounts"
                    stroke="var(--chart-1)"
                    strokeWidth={2}
                    dot={false}
                />
                <Line
                    yAxisId="totals"
                    type="monotone"
                    dataKey="households"
                    name="Households"
                    stroke="var(--chart-2)"
                    strokeWidth={2}
                    dot={false}
                />
                <Line
                    yAxisId="weekly"
                    type="monotone"
                    dataKey="activeUsers"
                    name="Active people"
                    stroke="var(--chart-1)"
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    dot={false}
                />
            </ComposedChart>
        </ResponsiveContainer>
    );
}

/**
 * Records or households per feature, biggest first. One measure per chart: on a
 * shared axis the household count is a sliver beside a busy feature, so the
 * card shows the two side by side and each chart keeps its own scale.
 */
export function FeatureChart({
    rows,
    metric,
}: {
    rows: { label: string; records: number; households: number }[];
    metric: 'records' | 'households';
}) {
    const narrow = useNarrowChart();

    return (
        <ResponsiveContainer width="100%" height={Math.max(240, rows.length * (narrow ? 30 : 34))}>
            <BarChart
                data={rows}
                layout="vertical"
                margin={{ top: 4, right: 12, bottom: 0, left: 4 }}
                accessibilityLayer
            >
                <CartesianGrid stroke="var(--color-rule)" horizontal={false} />
                <XAxis type="number" tick={axisTick} tickLine={false} axisLine={axisLine} allowDecimals={false} />
                <YAxis
                    type="category"
                    dataKey="label"
                    tick={axisTick}
                    tickLine={false}
                    axisLine={false}
                    width={narrow ? 104 : 132}
                />
                <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'var(--color-ink)' }} />
                <Bar
                    dataKey={metric}
                    name={metric === 'records' ? 'Records' : 'Households'}
                    fill={metric === 'records' ? 'var(--chart-1)' : 'var(--chart-2)'}
                    barSize={10}
                    radius={[0, 3, 3, 0]}
                />
            </BarChart>
        </ResponsiveContainer>
    );
}

/** Support reports per bucket, stacked by status. */
export function IssueStatusChart({ buckets }: { buckets: IssueBucket[] }) {
    const narrow = useNarrowChart();

    return (
        <ResponsiveContainer width="100%" height={narrow ? 220 : 260}>
            <BarChart data={buckets} margin={{ top: 8, right: 4, bottom: 0, left: narrow ? -10 : -16 }} accessibilityLayer>
                <CartesianGrid stroke="var(--color-rule)" vertical={false} />
                <XAxis
                    dataKey="label"
                    tick={axisTick}
                    tickLine={false}
                    axisLine={axisLine}
                    minTickGap={narrow ? 24 : 12}
                />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} width={36} />
                <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'var(--color-ink)' }} />
                <Legend wrapperStyle={legendStyle} />
                <Bar dataKey="open" stackId="issues" name="Open" fill="var(--chart-1)" />
                <Bar dataKey="in_progress" stackId="issues" name="In progress" fill="var(--chart-2)" />
                <Bar dataKey="resolved" stackId="issues" name="Resolved" fill="var(--chart-3)" radius={[3, 3, 0, 0]} />
            </BarChart>
        </ResponsiveContainer>
    );
}

/** Support reports per category in the chosen window. */
export function IssueCategoryChart({ rows }: { rows: { label: string; issues: number }[] }) {
    const narrow = useNarrowChart();

    return (
        <ResponsiveContainer width="100%" height={Math.max(200, rows.length * (narrow ? 38 : 44))}>
            <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 4 }} accessibilityLayer>
                <CartesianGrid stroke="var(--color-rule)" horizontal={false} />
                <XAxis type="number" tick={axisTick} tickLine={false} axisLine={axisLine} allowDecimals={false} />
                <YAxis
                    type="category"
                    dataKey="label"
                    tick={axisTick}
                    tickLine={false}
                    axisLine={false}
                    width={narrow ? 108 : 150}
                />
                <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'var(--color-ink)' }} />
                <Bar dataKey="issues" name="Reports" fill="var(--chart-1)" barSize={12} radius={[0, 3, 3, 0]} />
            </BarChart>
        </ResponsiveContainer>
    );
}

/** One value per label as horizontal bars: households per store, or per kind of item. */
export function LabelledBars({ rows, name }: { rows: { label: string; value: number }[]; name: string }) {
    const narrow = useNarrowChart();

    return (
        <ResponsiveContainer width="100%" height={Math.max(160, rows.length * (narrow ? 38 : 44))}>
            <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 4 }} accessibilityLayer>
                <CartesianGrid stroke="var(--color-rule)" horizontal={false} />
                <XAxis type="number" tick={axisTick} tickLine={false} axisLine={axisLine} allowDecimals={false} />
                <YAxis
                    type="category"
                    dataKey="label"
                    tick={axisTick}
                    tickLine={false}
                    axisLine={false}
                    width={narrow ? 108 : 150}
                />
                <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'var(--color-ink)' }} />
                <Bar dataKey="value" name={name} fill="var(--chart-1)" barSize={12} radius={[0, 3, 3, 0]} />
            </BarChart>
        </ResponsiveContainer>
    );
}

/** The same numbers behind each chart, for screen readers, print and small screens. */
export function GrowthTable({ rows }: { rows: GrowthRow[] }) {
    return (
        <Ledger
            columns={[
                { key: 'bucket', label: 'Period' },
                { key: 'accounts', label: 'Accounts', numeric: true },
                { key: 'households', label: 'Households', numeric: true },
                { key: 'new', label: 'New households', numeric: true },
                { key: 'active', label: 'Active people', numeric: true },
            ]}
            stack
            caption="Accounts, households and active people by period"
        >
            {rows.map((row) => (
                <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td className="ledger__num" data-label="Accounts">
                        {formatCount(row.accounts)}
                    </td>
                    <td className="ledger__num" data-label="Households">
                        {formatCount(row.households)}
                    </td>
                    <td className="ledger__num" data-label="New households">
                        {formatCount(row.newHouseholds)}
                    </td>
                    <td className="ledger__num" data-label="Active people">
                        {formatCount(row.activeUsers)}
                    </td>
                </tr>
            ))}
        </Ledger>
    );
}

export function FeatureTable({ rows }: { rows: { label: string; records: number; households: number }[] }) {
    return (
        <Ledger
            stack
            columns={[
                { key: 'feature', label: 'Feature' },
                { key: 'records', label: 'Records', numeric: true },
                { key: 'households', label: 'Households', numeric: true },
            ]}
            caption="Records and households by feature"
        >
            {rows.map((row) => (
                <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td className="ledger__num" data-label="Records">
                        {formatCount(row.records)}
                    </td>
                    <td className="ledger__num" data-label="Households">
                        {formatCount(row.households)}
                    </td>
                </tr>
            ))}
        </Ledger>
    );
}

export function IssueStatusTable({ buckets }: { buckets: IssueBucket[] }) {
    return (
        <Ledger
            stack
            columns={[
                { key: 'bucket', label: 'Period' },
                { key: 'open', label: 'Open', numeric: true },
                { key: 'progress', label: 'In progress', numeric: true },
                { key: 'resolved', label: 'Resolved', numeric: true },
            ]}
            caption="Support reports by period and status"
        >
            {buckets.map((bucket) => (
                <tr key={bucket.label}>
                    <th scope="row">{bucket.label}</th>
                    <td className="ledger__num" data-label="Open">
                        {formatCount(bucket.open)}
                    </td>
                    <td className="ledger__num" data-label="In progress">
                        {formatCount(bucket.in_progress)}
                    </td>
                    <td className="ledger__num" data-label="Resolved">
                        {formatCount(bucket.resolved)}
                    </td>
                </tr>
            ))}
        </Ledger>
    );
}

export function IssueCategoryTable({ rows }: { rows: { label: string; issues: number }[] }) {
    return (
        <Ledger
            stack
            columns={[
                { key: 'category', label: 'Category' },
                { key: 'issues', label: 'Reports', numeric: true },
            ]}
            caption="Support reports by category"
        >
            {rows.map((row) => (
                <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td className="ledger__num" data-label="Reports">
                        {formatCount(row.issues)}
                    </td>
                </tr>
            ))}
        </Ledger>
    );
}

/** What the database holds: estimated rows and size per table, and its size as Postgres reports it. */
export function DataUsedTable({
    rows,
    databaseSize,
}: {
    rows: { table: string; rows: number; bytes: number }[];
    databaseSize: number | null;
}) {
    const totalRows = rows.reduce((sum, row) => sum + row.rows, 0);

    return (
        <>
            <p className="admin-chart__figures">
                <strong>{formatCount(rows.length)}</strong> tables · about{' '}
                <strong>{formatCount(totalRows)}</strong> rows · <strong>{formatBytes(databaseSize)}</strong> on disk
            </p>
            <Ledger
                columns={[
                    { key: 'table', label: 'Table' },
                    { key: 'rows', label: 'Rows (estimated)', numeric: true },
                    { key: 'size', label: 'Size', numeric: true },
                ]}
                caption="Estimated rows and size of each table, biggest first"
                stack
            >
                {rows.map((row) => (
                    <tr key={row.table}>
                        <th scope="row">{row.table}</th>
                        <td className="ledger__num" data-label="Rows (estimated)">
                            {formatCount(row.rows)}
                        </td>
                        <td className="ledger__num" data-label="Size">
                            {formatBytes(row.bytes)}
                        </td>
                    </tr>
                ))}
            </Ledger>
        </>
    );
}

/** Weekly active households, new households and the running totals, as a table. */
export function ActivityTable({ rows }: { rows: ActivityRow[] }) {
    return (
        <Ledger
            stack
            columns={[
                { key: 'week', label: 'Week of' },
                { key: 'active', label: 'Active households', numeric: true },
                { key: 'new', label: 'New households', numeric: true },
                { key: 'households', label: 'All households', numeric: true },
                { key: 'users', label: 'All accounts', numeric: true },
            ]}
            caption="Households and accounts by week"
        >
            {rows.map((row) => (
                <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td className="ledger__num" data-label="Active households">
                        {formatCount(row.active)}
                    </td>
                    <td className="ledger__num" data-label="New households">
                        {formatCount(row.newHouseholds)}
                    </td>
                    <td className="ledger__num" data-label="All households">
                        {formatCount(row.households)}
                    </td>
                    <td className="ledger__num" data-label="All accounts">
                        {formatCount(row.users)}
                    </td>
                </tr>
            ))}
        </Ledger>
    );
}

/** Weekly active and new households as bars, with all households as a line. */
export function ActivityChart({ rows }: { rows: ActivityRow[] }) {
    const narrow = useNarrowChart();

    return (
        <ResponsiveContainer width="100%" height={narrow ? 230 : 290}>
            <ComposedChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: narrow ? -6 : -12 }} accessibilityLayer>
                <CartesianGrid stroke="var(--color-rule)" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={axisLine} minTickGap={narrow ? 24 : 12} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} width={44} />
                <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'var(--color-ink)' }} />
                <Legend wrapperStyle={legendStyle} />
                <Bar dataKey="active" name="Active households" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
                <Bar dataKey="newHouseholds" name="New households" fill="var(--chart-2)" radius={[3, 3, 0, 0]} />
                <Line
                    type="monotone"
                    dataKey="households"
                    name="All households"
                    stroke="var(--chart-3)"
                    strokeWidth={2}
                    dot={false}
                />
            </ComposedChart>
        </ResponsiveContainer>
    );
}

/** One feature's records and households each week. */
export function FeatureWeekChart({ rows }: { rows: { label: string; records: number; households: number }[] }) {
    const narrow = useNarrowChart();

    return (
        <ResponsiveContainer width="100%" height={narrow ? 220 : 260}>
            <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: narrow ? -10 : -16 }} accessibilityLayer>
                <CartesianGrid stroke="var(--color-rule)" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={axisLine} minTickGap={narrow ? 24 : 12} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} width={44} />
                <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'var(--color-ink)' }} />
                <Legend wrapperStyle={legendStyle} />
                <Bar dataKey="records" name="Records" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
                <Bar dataKey="households" name="Households" fill="var(--chart-2)" radius={[3, 3, 0, 0]} />
            </BarChart>
        </ResponsiveContainer>
    );
}

export function FeatureWeekTable({ rows }: { rows: { label: string; records: number; households: number }[] }) {
    return (
        <Ledger
            stack
            columns={[
                { key: 'week', label: 'Week of' },
                { key: 'records', label: 'Records', numeric: true },
                { key: 'households', label: 'Households', numeric: true },
            ]}
            caption="Records and households by week"
        >
            {rows.map((row) => (
                <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td className="ledger__num" data-label="Records">
                        {formatCount(row.records)}
                    </td>
                    <td className="ledger__num" data-label="Households">
                        {formatCount(row.households)}
                    </td>
                </tr>
            ))}
        </Ledger>
    );
}

/** A label and one count per row, behind LabelledBars. */
export function LabelledTable({ rows, label, name }: { rows: { label: string; value: number }[]; label: string; name: string }) {
    return (
        <Ledger
            stack
            columns={[
                { key: 'label', label },
                { key: 'value', label: name, numeric: true },
            ]}
            caption={`${name} by ${label.toLowerCase()}`}
        >
            {rows.map((row) => (
                <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td className="ledger__num" data-label={name}>
                        {formatCount(row.value)}
                    </td>
                </tr>
            ))}
        </Ledger>
    );
}

/** Starting week down the side, weeks since across the top, each cell the percent still active. */
export function RetentionTable({ grid }: { grid: { columns: number; lines: RetentionLine[] } }) {
    const offsets = Array.from({ length: grid.columns }, (_, index) => index);

    return (
        <Ledger
            columns={[
                { key: 'cohort', label: 'Started the week of' },
                { key: 'households', label: 'Households', numeric: true },
                ...offsets.map((offset) => ({
                    key: `w${offset}`,
                    label: offset === 0 ? 'First week' : `Week ${offset}`,
                    numeric: true,
                })),
            ]}
            caption="Percent of each starting week's households active in later weeks"
        >
            {grid.lines.map((line) => (
                <tr key={line.label}>
                    <th scope="row">{line.label}</th>
                    <td className="ledger__num">{formatCount(line.households)}</td>
                    {line.weeks.map((value, index) => (
                        <td key={index} className="ledger__num">
                            {value === null ? '' : `${value}%`}
                        </td>
                    ))}
                </tr>
            ))}
        </Ledger>
    );
}

export { ChartCard };
