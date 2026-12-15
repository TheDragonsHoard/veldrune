import { describe, expect, it } from 'vitest';
import type { AdminGrowthPoint, AdminIssueTrendPoint } from './adminApi';
import {
    AUDIT_DATE_SHORTCUTS,
    auditDateRange,
    featureRows,
    formatBytes,
    growthIsEmpty,
    growthRows,
    issueBuckets,
    issueCategoryRows,
    parseRange,
    rangeDays,
    rangeSentence,
    statusLabel,
    tableRows,
    activityRows,
    featureChoices,
    featureWeekSeries,
    parseWeeks,
    retentionGrid,
    screenRows,
    summaryCount,
} from './adminMath';

const growthPoint = (overrides: Partial<AdminGrowthPoint> = {}): AdminGrowthPoint => ({
    bucket_start: '2026-12-01',
    new_users: 1,
    total_users: 3,
    new_households: 0,
    total_households: 2,
    active_users: 2,
    ...overrides,
});

describe('the admin overview range', () => {
    it('keeps the range in the URL and falls back to 30 days', () => {
        expect(parseRange('7')).toBe('7');
        expect(parseRange('all')).toBe('all');
        expect(parseRange('nonsense')).toBe('30');
        expect(parseRange(null)).toBe('30');
        expect(rangeDays('90')).toBe(90);
        expect(rangeDays('all')).toBeNull();
    });

    it('says which window a chart is showing', () => {
        expect(rangeSentence('7')).toBe('The last seven days, by day.');
        expect(rangeSentence('30')).toBe('The last 30 days, by day.');
        expect(rangeSentence('all')).toBe('Since the first account, by week.');
    });
});

describe('growth chart data', () => {
    it('labels each bucket and keeps every series', () => {
        const [row] = growthRows([growthPoint({ bucket_start: '2026-12-01' })]);
        expect(row.label).toBe('Dec 1');
        expect(row.accounts).toBe(3);
        expect(row.households).toBe(2);
        expect(row.activeUsers).toBe(2);
    });

    it('treats an all-zero window as empty', () => {
        const empty = growthPoint({
            new_users: 0,
            total_users: 0,
            new_households: 0,
            total_households: 0,
            active_users: 0,
        });
        expect(growthIsEmpty([empty])).toBe(true);
        expect(growthIsEmpty([growthPoint()])).toBe(false);
    });
});

describe('feature use', () => {
    it('puts the most used feature first and keeps the household count', () => {
        const rows = featureRows([
            { feature: 'pets', label: 'Pets', records: 2, households: 1 },
            { feature: 'shopping', label: 'Shopping list items', records: 20, households: 4 },
        ]);
        expect(rows.map((row) => row.label)).toEqual(['Shopping list items', 'Pets']);
        expect(rows[0].households).toBe(4);
    });
});

describe('support trends', () => {
    const trend = (overrides: Partial<AdminIssueTrendPoint> = {}): AdminIssueTrendPoint => ({
        bucket_start: '2026-12-01',
        category: 'bug',
        status: 'open',
        issues: 1,
        ...overrides,
    });

    it('fills a status that a bucket has none of with zero', () => {
        const [bucket] = issueBuckets([trend(), trend({ status: 'resolved', issues: 2 })]);
        expect(bucket.open).toBe(1);
        expect(bucket.in_progress).toBe(0);
        expect(bucket.resolved).toBe(2);
    });

    it('adds category totals in plain words, biggest first', () => {
        const rows = issueCategoryRows([
            trend({ category: 'bug', issues: 1 }),
            trend({ category: 'calendar', issues: 3 }),
            trend({ category: 'other', issues: 2, status: 'resolved' }),
        ]);
        expect(rows).toEqual([
            { label: 'Calendar', issues: 3 },
            { label: 'Other', issues: 2 },
            { label: 'Something broken', issues: 1 },
        ]);
    });

    it('writes statuses as people say them', () => {
        expect(statusLabel('in_progress')).toBe('In progress');
    });
});

describe('the audit log date shortcuts', () => {
    const now = new Date(2026, 11, 9, 15, 30);

    it('covers today, the last week, the last month and this month', () => {
        expect(auditDateRange('today', now)).toEqual({ from: '2026-12-09', to: '2026-12-09' });
        expect(auditDateRange('7', now)).toEqual({ from: '2026-12-03', to: '2026-12-09' });
        expect(auditDateRange('30', now)).toEqual({ from: '2026-11-10', to: '2026-12-09' });
        expect(auditDateRange('month', now)).toEqual({ from: '2026-12-01', to: '2026-12-09' });
    });

    it('starts the month on the first, even across a year boundary', () => {
        expect(auditDateRange('month', new Date(2027, 0, 3))).toEqual({ from: '2027-01-01', to: '2027-01-03' });
    });

    it('names the four shortcuts', () => {
        expect(AUDIT_DATE_SHORTCUTS.map((option) => option.label)).toEqual([
            'Today',
            'Last 7 days',
            'Last 30 days',
            'This month',
        ]);
    });
});

describe('what the database holds', () => {
    it('sorts tables by size, then rows, then name', () => {
        const rows = tableRows([
            { table_name: 'zoomed', estimated_rows: 3, total_bytes: 8192 },
            { table_name: 'alpha', estimated_rows: 3, total_bytes: 8192 },
            { table_name: 'busy', estimated_rows: 12, total_bytes: 8192 },
            { table_name: 'heavy', estimated_rows: 1, total_bytes: 90_000 },
        ]);
        expect(rows.map((row) => row.table)).toEqual(['heavy', 'busy', 'alpha', 'zoomed']);
        expect(rows[0]).toEqual({ table: 'heavy', rows: 1, bytes: 90_000 });
    });

    it('writes bytes the way a reader says them', () => {
        expect(formatBytes(900)).toBe('900 B');
        expect(formatBytes(2048)).toBe('2.0 KB');
        expect(formatBytes(21_458_944)).toBe('20 MB');
        expect(formatBytes(null)).toBe('Unknown');
    });
});

describe('the usage page', () => {
    it('keeps the weeks in the URL and falls back to 12', () => {
        expect(parseWeeks('26')).toBe(26);
        expect(parseWeeks('5')).toBe(12);
        expect(parseWeeks(null)).toBe(12);
    });

    const weekRow = (week_start: string, feature: string, records: number, households = 10) => ({
        week_start,
        feature,
        label: feature === 'shopping' ? 'Shopping' : 'Recipes',
        records,
        households,
    });

    it('offers the most used features first', () => {
        const rows = [
            weekRow('2026-12-07', 'recipes', 4),
            weekRow('2026-12-07', 'shopping', 9),
            weekRow('2026-11-30', 'recipes', 2),
        ];
        expect(featureChoices(rows)).toEqual([
            { feature: 'shopping', label: 'Shopping' },
            { feature: 'recipes', label: 'Recipes' },
        ]);
    });

    it('draws one feature week by week, oldest first', () => {
        const rows = [
            weekRow('2026-12-07', 'recipes', 4, 11),
            weekRow('2026-11-30', 'recipes', 2, 10),
            weekRow('2026-12-07', 'shopping', 9),
        ];
        const series = featureWeekSeries(rows, 'recipes');
        expect(series.map((row) => row.records)).toEqual([2, 4]);
        expect(series[1].households).toBe(11);
    });

    it('turns weekly activity into chart rows, oldest first', () => {
        const rows = activityRows([
            { week_start: '2026-12-07', active_households: 12, new_households: 2, total_households: 30, total_users: 70 },
            { week_start: '2026-11-30', active_households: 10, new_households: 1, total_households: 28, total_users: 66 },
        ]);
        expect(rows.map((row) => row.active)).toEqual([10, 12]);
        expect(rows[1]).toMatchObject({ newHouseholds: 2, households: 30, users: 70 });
    });

    it('shows retention as a percent of each starting week', () => {
        const grid = retentionGrid([
            { cohort_week: '2026-11-30', households: 20, week_offset: 0, active: 20 },
            { cohort_week: '2026-11-30', households: 20, week_offset: 1, active: 15 },
            { cohort_week: '2026-12-07', households: 10, week_offset: 0, active: 9 },
        ]);
        expect(grid.columns).toBe(2);
        expect(grid.lines).toHaveLength(2);
        expect(grid.lines[0].weeks).toEqual([100, 75]);
        expect(grid.lines[1].weeks).toEqual([90, null]);
    });

    it('lists the busiest screens first and stops at the limit', () => {
        const rows = screenRows(
            [
                { screen: '/h/:id/kitchen', views: 4, days_seen: 2 },
                { screen: '/h/:id/shopping', views: 9, days_seen: 3 },
                { screen: '/account', views: 1, days_seen: 1 },
            ],
            2,
        );
        expect(rows).toEqual([
            { label: '/h/:id/shopping', value: 9 },
            { label: '/h/:id/kitchen', value: 4 },
        ]);
    });

    it('never shows a small group as a number', () => {
        expect(summaryCount(null)).toBe('Fewer than 10');
        expect(summaryCount(1234)).toBe('1,234');
    });
});
