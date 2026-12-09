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
    it('sorts tables by rows, then by name', () => {
        const rows = tableRows([
            { table_name: 'zoomed', row_count: 3 },
            { table_name: 'alpha', row_count: 3 },
            { table_name: 'busy', row_count: 12 },
        ]);
        expect(rows.map((row) => row.table)).toEqual(['busy', 'alpha', 'zoomed']);
    });

    it('writes bytes the way a reader says them', () => {
        expect(formatBytes(900)).toBe('900 B');
        expect(formatBytes(2048)).toBe('2.0 KB');
        expect(formatBytes(21_458_944)).toBe('20 MB');
        expect(formatBytes(null)).toBe('Unknown');
    });
});
