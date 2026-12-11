import { describe, expect, it } from 'vitest';
import type { AdminStoreUsage } from './adminPricesApi';
import {
    ALL_KINDS,
    ANALYST_DOWNLOADS,
    csvCell,
    downloadName,
    toCsv,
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

function usage(week_start: string, store_name: string, department: string, households: number): AdminStoreUsage {
    return { week_start, store_name, department, households, purchases: households * 2 };
}

const ROWS: AdminStoreUsage[] = [
    usage('2026-11-23', 'Kroger', ALL_KINDS, 14),
    usage('2026-11-23', 'Kroger', 'Produce', 12),
    usage('2026-11-30', 'Kroger', ALL_KINDS, 18),
    usage('2026-11-30', 'Kroger', 'Produce', 15),
    usage('2026-11-30', 'Kroger', 'Dairy & Eggs', 11),
    usage('2026-11-30', 'Aldi', ALL_KINDS, 22),
    usage('2026-11-23', 'Aldi', ALL_KINDS, 10),
];

describe('the page settings in the address', () => {
    it('keeps only the offered choices', () => {
        expect(readWeeks('52')).toBe(52);
        expect(readWeeks('7')).toBe(12);
        expect(readWeeks(null)).toBe(12);
        expect(readPriceDays('30')).toBe(30);
        expect(readPriceDays('abc')).toBe(90);
    });
});

describe('store usage', () => {
    it('finds the latest week with a store total', () => {
        expect(latestWeek(ROWS)).toBe('2026-11-30');
        expect(latestWeek([])).toBeNull();
    });

    it('lists households per store for a week, most first', () => {
        expect(storeTotals(ROWS, '2026-11-30')).toEqual([
            { label: 'Aldi', value: 22 },
            { label: 'Kroger', value: 18 },
        ]);
        expect(storeTotals(ROWS, null)).toEqual([]);
    });

    it('uses the database total for a store, never a sum of its kinds', () => {
        // Produce 15 + Dairy 11 would be 26; the distinct count is 18
        expect(storeTotals(ROWS, '2026-11-30').find((row) => row.label === 'Kroger')?.value).toBe(18);
    });

    it('orders stores by their best week and lists the weeks oldest first', () => {
        expect(storeNames(ROWS)).toEqual(['Aldi', 'Kroger']);
        expect(weeksOf(ROWS)).toEqual(['2026-11-23', '2026-11-30']);
    });

    it('leaves a week empty where a store had no group of the minimum', () => {
        const table = storeWeekTable([...ROWS, usage('2026-12-07', 'Aldi', ALL_KINDS, 11)]);
        expect(table).toEqual([
            { store: 'Aldi', weeks: [10, 22, 11] },
            { store: 'Kroger', weeks: [14, 18, null] },
        ]);
    });

    it('gives one store\'s kinds of item in its latest counted week', () => {
        expect(kindTotals(ROWS, 'Kroger')).toEqual({
            week: '2026-11-30',
            rows: [
                { label: 'Produce', value: 15 },
                { label: 'Dairy & Eggs', value: 11 },
            ],
        });
        expect(kindTotals(ROWS, null)).toEqual({ week: null, rows: [] });
        expect(kindTotals(ROWS, 'Aldi')).toEqual({ week: null, rows: [] });
    });
});

describe('price wording', () => {
    it('says which way a price moved and by how much', () => {
        expect(trendText({ first_cents: 399, last_cents: 449, change_percent: 12.5 })).toBe('Up 12.5% ($3.99 to $4.49)');
        expect(trendText({ first_cents: 449, last_cents: 399, change_percent: -11.1 })).toBe('Down 11.1% ($4.49 to $3.99)');
        expect(trendText({ first_cents: 200, last_cents: 200, change_percent: 0 })).toBe('No change ($2.00)');
    });

    it('names a shared feed apart from household prices', () => {
        expect(trendReach({ households: 0 })).toBe('Shared feed');
        expect(trendReach({ households: 12 })).toBe('12 households');
    });

    it('explains why a price was held', () => {
        expect(heldText({ price_cents: 873, previous_cents: 349, quality_reason: null })).toBe('Up 150% from $3.49');
        expect(heldText({ price_cents: 100, previous_cents: null, quality_reason: 'Changed 70% in 30 days' })).toBe(
            'Changed 70% in 30 days',
        );
        expect(heldText({ price_cents: 100, previous_cents: null, quality_reason: null })).toBe('Held for review');
    });
});

describe('job runs', () => {
    it('names the jobs and leaves an unknown one as it is', () => {
        expect(jobLabel('store-usage')).toBe('Store usage');
        expect(jobLabel('something-new')).toBe('something-new');
    });

    it('says how long a run took', () => {
        expect(runTook({ started_at: '2026-12-07T05:00:00Z', finished_at: null })).toBeNull();
        expect(runTook({ started_at: '2026-12-07T05:00:00Z', finished_at: '2026-12-07T05:00:00.400Z' })).toBe('under a second');
        expect(runTook({ started_at: '2026-12-07T05:00:00Z', finished_at: '2026-12-07T05:00:03Z' })).toBe('3 s');
        expect(runTook({ started_at: '2026-12-07T05:00:00Z', finished_at: '2026-12-07T05:05:00Z' })).toBe('5 min');
    });

    it('sums up a run, with the groups left out for being small', () => {
        expect(runSummary({ rows_read: 120, rows_written: 14, rows_held: 0, detail: null })).toBe('Read 120 · wrote 14');
        expect(
            runSummary({ rows_read: 120, rows_written: 14, rows_held: 2, detail: { groups_hidden: 3, min_households: 10 } }),
        ).toBe('Read 120 · wrote 14 · held 2 · 3 groups under 10 households left out');
        expect(runSummary({ rows_read: 1, rows_written: 0, rows_held: 0, detail: { groups_hidden: 1 } })).toBe(
            'Read 1 · wrote 0 · 1 group under 10 households left out',
        );
    });
});

describe('downloads', () => {
    it('quotes what needs quoting and leaves plain values alone', () => {
        expect(csvCell('Milk')).toBe('Milk');
        expect(csvCell('Eggs, large')).toBe('"Eggs, large"');
        expect(csvCell('12" pizza')).toBe('"12"" pizza"');
        expect(csvCell('two\nlines')).toBe('"two\nlines"');
        expect(csvCell(null)).toBe('');
        expect(csvCell(349)).toBe('349');
        expect(csvCell(false)).toBe('false');
    });

    it('never lets a cell run as a spreadsheet formula', () => {
        expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
        expect(csvCell('+1 free')).toBe("'+1 free");
        expect(csvCell('@sum')).toBe("'@sum");
        // A negative number is a number, not text, so it stays as it is
        expect(csvCell(-14.3)).toBe('-14.3');
    });

    it('writes a header and one line per row, in the given column order', () => {
        expect(toCsv(['a', 'b'], [{ b: 2, a: 1 }, { a: 'x' }])).toBe('a,b\r\n1,2\r\nx,\r\n');
        expect(toCsv(['a'], [])).toBe('a\r\n');
    });

    it('names each download for its dataset and day', () => {
        expect(downloadName('offer_facts', '2026-12-11')).toBe('veldrune-offer-facts-2026-12-11.csv');
    });

    it('lists every analyst view once, each with columns and windows', () => {
        expect(ANALYST_DOWNLOADS.map((d) => d.dataset)).toEqual([
            'offer_facts',
            'price_observations',
            'store_usage_weekly',
            'price_trends_weekly',
        ]);
        for (const download of ANALYST_DOWNLOADS) {
            expect(download.columns.length).toBeGreaterThan(3);
            expect(download.columns.some((c) => /household_id|person|address/.test(c))).toBe(false);
            expect(download.choices.length).toBeGreaterThan(0);
        }
    });
});
