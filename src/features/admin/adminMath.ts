import { formatMonthDay, localDay } from '../../lib/dates';
import type {
    AdminErrorRow,
    AdminFeatureRow,
    AdminGrowthPoint,
    AdminIssueTrendPoint,
    AdminTableCount,
} from './adminApi';
import type { ActivityWeekRow, FeatureWeekRow, RetentionRow, ScreenRow } from './adminInsightsApi';

/*
  The overview's chart data, kept out of the components so it can be tested
  without a browser or a database. Nothing here reads a row of content: the
  inputs are already counts and buckets from the database's aggregates.
*/

export type RangeKey = '7' | '30' | '90' | 'all';

export interface RangeChoice {
    key: RangeKey;
    label: string;
    days: number | null;
}

export const RANGES: RangeChoice[] = [
    { key: '7', label: 'Last 7 days', days: 7 },
    { key: '30', label: 'Last 30 days', days: 30 },
    { key: '90', label: 'Last 90 days', days: 90 },
    { key: 'all', label: 'All time', days: null },
];

/** The range in the URL: anything unrecognised falls back to 30 days. */
export function parseRange(value: string | null | undefined): RangeKey {
    const found = RANGES.find((range) => range.key === value);
    return found ? found.key : '30';
}

/** The number of days to ask the database for; null means all time. */
export function rangeDays(key: RangeKey): number | null {
    const found = RANGES.find((range) => range.key === key);
    return found ? found.days : 30;
}

/** The sentence under the range picker, so the window is never a guess. */
export function rangeSentence(key: RangeKey): string {
    if (key === 'all') return 'Since the first account, by week.';
    return key === '7' ? 'The last seven days, by day.' : `The last ${key} days, by day.`;
}

export interface GrowthRow {
    label: string;
    accounts: number;
    households: number;
    newHouseholds: number;
    activeUsers: number;
}

/** The growth points in the shape the chart reads, labels already friendly. */
export function growthRows(points: AdminGrowthPoint[]): GrowthRow[] {
    return points.map((point) => ({
        label: formatMonthDay(point.bucket_start),
        accounts: Number(point.total_users ?? 0),
        households: Number(point.total_households ?? 0),
        newHouseholds: Number(point.new_households ?? 0),
        activeUsers: Number(point.active_users ?? 0),
    }));
}

/** True when a growth window has nothing worth drawing yet. */
export function growthIsEmpty(points: AdminGrowthPoint[]): boolean {
    return points.every(
        (point) =>
            Number(point.total_users ?? 0) === 0 &&
            Number(point.total_households ?? 0) === 0 &&
            Number(point.active_users ?? 0) === 0 &&
            Number(point.new_households ?? 0) === 0,
    );
}

/** Feature use, biggest first, with the households count kept alongside. */
export function featureRows(rows: AdminFeatureRow[]): { label: string; records: number; households: number }[] {
    return [...rows]
        .map((row) => ({
            label: row.label,
            records: Number(row.records ?? 0),
            households: Number(row.households ?? 0),
        }))
        .sort((a, b) => b.records - a.records);
}

export const STATUSES = ['open', 'in_progress', 'resolved'] as const;

export type IssueStatus = (typeof STATUSES)[number];

const STATUS_LABELS: Record<IssueStatus, string> = {
    open: 'Open',
    in_progress: 'In progress',
    resolved: 'Resolved',
};

export function statusLabel(status: IssueStatus): string {
    return STATUS_LABELS[status];
}

export const CATEGORY_LABELS: Record<string, string> = {
    bug: 'Something broken',
    account: 'Sign-in and account',
    calendar: 'Calendar',
    billing: 'Budget and billing',
    data: 'Missing or wrong data',
    other: 'Other',
};

export function categoryLabel(category: string): string {
    return CATEGORY_LABELS[category] ?? category;
}

export interface IssueBucket {
    label: string;
    open: number;
    in_progress: number;
    resolved: number;
}

/**
 * Issue counts over time, one row per bucket, split by status. Buckets come
 * from the database already grouped; a bucket with no report for a status is
 * zero rather than missing, so the stacked bars line up.
 */
export function issueBuckets(rows: AdminIssueTrendPoint[]): IssueBucket[] {
    const byBucket = new Map<string, IssueBucket>();
    for (const row of rows) {
        const key = row.bucket_start;
        const bucket =
            byBucket.get(key) ??
            ({ label: formatMonthDay(key), open: 0, in_progress: 0, resolved: 0 } satisfies IssueBucket);
        if (row.status in bucket) bucket[row.status] += Number(row.issues ?? 0);
        byBucket.set(key, bucket);
    }
    return [...byBucket.values()];
}

/** Total reports per category in the window, biggest first. */
export function issueCategoryRows(rows: AdminIssueTrendPoint[]): { label: string; issues: number }[] {
    const totals = new Map<string, number>();
    for (const row of rows) {
        totals.set(row.category, (totals.get(row.category) ?? 0) + Number(row.issues ?? 0));
    }
    return [...totals.entries()]
        .map(([category, issues]) => ({ label: categoryLabel(category), issues }))
        .sort((a, b) => b.issues - a.issues);
}

export type AuditDateKey = 'today' | '7' | '30' | 'month';

export const AUDIT_DATE_SHORTCUTS: { key: AuditDateKey; label: string }[] = [
    { key: 'today', label: 'Today' },
    { key: '7', label: 'Last 7 days' },
    { key: '30', label: 'Last 30 days' },
    { key: 'month', label: 'This month' },
];

/**
 * The From/To dates a shortcut fills in, on the reader's own calendar, ending
 * today (so "Last 7 days" includes today). A date input carries a plain day;
 * the audit function reads it as a day too.
 */
export function auditDateRange(key: AuditDateKey, now: Date = new Date()): { from: string; to: string } {
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (key === '7') from.setDate(from.getDate() - 6);
    else if (key === '30') from.setDate(from.getDate() - 29);
    else if (key === 'month') from.setDate(1);
    return { from: localDay(from), to: localDay(now) };
}

/** Estimated rows and size per table for "what the database holds", biggest on disk first. */
export function tableRows(tables: AdminTableCount[]): { table: string; rows: number; bytes: number }[] {
    return [...tables]
        .map((row) => ({
            table: row.table_name,
            rows: Number(row.estimated_rows ?? 0),
            bytes: Number(row.total_bytes ?? 0),
        }))
        .sort((a, b) => b.bytes - a.bytes || b.rows - a.rows || a.table.localeCompare(b.table));
}

/* ---- the Usage page (stage3b_admin_gaps) ---- */

export const USAGE_WEEKS = [4, 12, 26, 52] as const;

/** The weeks in the URL (?weeks=): anything else falls back to 12. */
export function parseWeeks(value: string | null | undefined): number {
    const n = Number(value);
    return (USAGE_WEEKS as readonly number[]).includes(n) ? n : 12;
}

/** The features that appear in the weekly rows, the most used first. */
export function featureChoices(rows: FeatureWeekRow[]): { feature: string; label: string }[] {
    const totals = new Map<string, { label: string; records: number }>();
    for (const row of rows) {
        const seen = totals.get(row.feature) ?? { label: row.label, records: 0 };
        seen.records += Number(row.records ?? 0);
        totals.set(row.feature, seen);
    }
    return [...totals.entries()]
        .sort((a, b) => b[1].records - a[1].records || a[1].label.localeCompare(b[1].label))
        .map(([feature, { label }]) => ({ feature, label }));
}

/** One feature's records and households, week by week, labelled by the week's Monday. */
export function featureWeekSeries(
    rows: FeatureWeekRow[],
    feature: string,
): { label: string; records: number; households: number }[] {
    return rows
        .filter((row) => row.feature === feature)
        .sort((a, b) => a.week_start.localeCompare(b.week_start))
        .map((row) => ({
            label: formatMonthDay(row.week_start),
            records: Number(row.records ?? 0),
            households: Number(row.households ?? 0),
        }));
}

export interface ActivityRow {
    label: string;
    active: number;
    newHouseholds: number;
    households: number;
    users: number;
}

export function activityRows(rows: ActivityWeekRow[]): ActivityRow[] {
    return [...rows]
        .sort((a, b) => a.week_start.localeCompare(b.week_start))
        .map((row) => ({
            label: formatMonthDay(row.week_start),
            active: Number(row.active_households ?? 0),
            newHouseholds: Number(row.new_households ?? 0),
            households: Number(row.total_households ?? 0),
            users: Number(row.total_users ?? 0),
        }));
}

export interface RetentionLine {
    label: string;
    households: number;
    /** Percent of the starting households active in week 0, 1, 2…; null for a week that hasn't come yet. */
    weeks: (number | null)[];
}

/** Starting weeks as rows, weeks since starting as columns, each a percent of that week's households. */
export function retentionGrid(rows: RetentionRow[]): { columns: number; lines: RetentionLine[] } {
    const columns = rows.reduce((max, row) => Math.max(max, Number(row.week_offset) + 1), 0);
    const byCohort = new Map<string, RetentionLine>();
    for (const row of [...rows].sort((a, b) => a.cohort_week.localeCompare(b.cohort_week))) {
        const households = Number(row.households ?? 0);
        const line = byCohort.get(row.cohort_week) ?? {
            label: formatMonthDay(row.cohort_week),
            households,
            weeks: Array.from({ length: columns }, () => null),
        };
        line.weeks[Number(row.week_offset)] = households > 0 ? Math.round((Number(row.active ?? 0) / households) * 100) : 0;
        byCohort.set(row.cohort_week, line);
    }
    return { columns, lines: [...byCohort.values()] };
}

/** The most visited screens, biggest first, for the bar chart. */
export function screenRows(rows: ScreenRow[], limit = 15): { label: string; value: number }[] {
    return [...rows]
        .map((row) => ({ label: row.screen, value: Number(row.views ?? 0) }))
        .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
        .slice(0, limit);
}

/** "Fewer than 10" rather than a small number that could point at one household. */
export function summaryCount(value: number | null, minimum = 10): string {
    return value === null || value === undefined ? `Fewer than ${minimum}` : formatCount(Number(value));
}

/** Where an error happened: the Edge Function's name, or the page it broke on. */
export function errorWhere(row: AdminErrorRow): string {
    if (row.function_name) return `${row.function_name} (function)`;
    return row.page ? row.page : 'In the app';
}

/** "1.2 MB": bytes as a reader would say them. */
export function formatBytes(bytes: number | null): string {
    if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return 'Unknown';
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let value = bytes / 1024;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit += 1;
    }
    return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

const countFormat = new Intl.NumberFormat('en-US');

/** "12,480": a count as written in a table or a readout. */
export function formatCount(value: number): string {
    return countFormat.format(value);
}
