import { formatCents } from '../shopping/money';
import type { AdminAnalyticsRun, AdminHeldPrice, AdminPriceTrend, AdminStoreUsage } from './adminPricesApi';

/*
  The admin Prices page's arithmetic, kept apart from the page so it is tested
  without a database. Nothing here can make a small group visible: the rows come
  from functions that already left out every group under the minimum, and the
  store total is the database's own distinct count ('All kinds'), never a sum of
  kinds, since one household buying produce and dairy would count twice.
*/

export const ALL_KINDS = 'All kinds';

export const WEEK_CHOICES = [4, 12, 52] as const;
export const DEFAULT_WEEKS = 12;

/** ?weeks= as one of the choices, else the default. */
export function readWeeks(value: string | null): number {
    const n = Number(value);
    return (WEEK_CHOICES as readonly number[]).includes(n) ? n : DEFAULT_WEEKS;
}

export const PRICE_DAY_CHOICES = [30, 90, 365] as const;
export const DEFAULT_PRICE_DAYS = 90;

/** ?pdays= as one of the choices, else the default. */
export function readPriceDays(value: string | null): number {
    const n = Number(value);
    return (PRICE_DAY_CHOICES as readonly number[]).includes(n) ? n : DEFAULT_PRICE_DAYS;
}

export interface LabelledValue {
    label: string;
    value: number;
}

/** The latest week that has any store total, or null. */
export function latestWeek(rows: AdminStoreUsage[]): string | null {
    let latest: string | null = null;
    for (const row of rows) {
        if (row.department === ALL_KINDS && (latest === null || row.week_start > latest)) latest = row.week_start;
    }
    return latest;
}

/** Households per store in one week, most first. */
export function storeTotals(rows: AdminStoreUsage[], week: string | null): LabelledValue[] {
    if (!week) return [];
    return rows
        .filter((row) => row.department === ALL_KINDS && row.week_start === week)
        .map((row) => ({ label: row.store_name, value: row.households }))
        .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

/** Every store with a total in the window, most households in its best week first. */
export function storeNames(rows: AdminStoreUsage[]): string[] {
    const best = new Map<string, number>();
    for (const row of rows) {
        if (row.department !== ALL_KINDS) continue;
        best.set(row.store_name, Math.max(best.get(row.store_name) ?? 0, row.households));
    }
    return [...best.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}

/** The weeks in the window that have any total, oldest first. */
export function weeksOf(rows: AdminStoreUsage[]): string[] {
    return [...new Set(rows.filter((row) => row.department === ALL_KINDS).map((row) => row.week_start))].sort();
}

/** Each store's households week by week; null where the week's group was under the minimum. */
export function storeWeekTable(rows: AdminStoreUsage[]): { store: string; weeks: (number | null)[] }[] {
    const weeks = weeksOf(rows);
    const byKey = new Map<string, number>();
    for (const row of rows) {
        if (row.department === ALL_KINDS) byKey.set(`${row.store_name}\u0000${row.week_start}`, row.households);
    }
    return storeNames(rows).map((store) => ({
        store,
        weeks: weeks.map((week) => byKey.get(`${store}\u0000${week}`) ?? null),
    }));
}

/** One store's households per kind of item in its latest counted week, most first. */
export function kindTotals(rows: AdminStoreUsage[], store: string | null): { week: string | null; rows: LabelledValue[] } {
    if (!store) return { week: null, rows: [] };
    const own = rows.filter((row) => row.store_name === store && row.department !== ALL_KINDS);
    const week = own.reduce<string | null>((latest, row) => (latest === null || row.week_start > latest ? row.week_start : latest), null);
    return {
        week,
        rows: own
            .filter((row) => row.week_start === week)
            .map((row) => ({ label: row.department, value: row.households }))
            .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)),
    };
}

/** "Up 12.5% ($3.99 to $4.49)", "No change ($2.00)". */
export function trendText(trend: Pick<AdminPriceTrend, 'first_cents' | 'last_cents' | 'change_percent'>): string {
    if (trend.first_cents === trend.last_cents) return `No change (${formatCents(trend.last_cents)})`;
    const direction = trend.last_cents > trend.first_cents ? 'Up' : 'Down';
    const percent = trend.change_percent === null ? '' : ` ${Math.abs(trend.change_percent)}%`;
    return `${direction}${percent} (${formatCents(trend.first_cents)} to ${formatCents(trend.last_cents)})`;
}

/** Who a trend's prices come from: a shared feed, or how many households. */
export function trendReach(trend: Pick<AdminPriceTrend, 'households'>): string {
    return trend.households > 0 ? `${trend.households} households` : 'Shared feed';
}

/** "Up 150% from $3.49", or the reason it was held when there was no earlier price. */
export function heldText(price: Pick<AdminHeldPrice, 'price_cents' | 'previous_cents' | 'quality_reason'>): string {
    if (price.previous_cents && price.previous_cents > 0) {
        const percent = Math.round((100 * (price.price_cents - price.previous_cents)) / price.previous_cents);
        return `${percent >= 0 ? 'Up' : 'Down'} ${Math.abs(percent)}% from ${formatCents(price.previous_cents)}`;
    }
    return price.quality_reason ?? 'Held for review';
}

const JOB_LABELS: Record<string, string> = {
    'price-history': 'Price history',
    'price-retention': 'Observation retention',
    'offers-retention': 'Deal and flyer retention',
    'store-usage': 'Store usage',
};

/** A job's name in words. */
export function jobLabel(job: string): string {
    return JOB_LABELS[job] ?? job;
}

/** How long a run took, "under a second" or "3 s"; null while it is still running. */
export function runTook(run: Pick<AdminAnalyticsRun, 'started_at' | 'finished_at'>): string | null {
    if (!run.finished_at) return null;
    const ms = new Date(run.finished_at).getTime() - new Date(run.started_at).getTime();
    if (!Number.isFinite(ms) || ms < 1000) return 'under a second';
    const seconds = Math.round(ms / 1000);
    return seconds < 120 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;
}

/** "Read 120 · wrote 14 · 3 groups under 10 households left out". */
export function runSummary(run: Pick<AdminAnalyticsRun, 'rows_read' | 'rows_written' | 'rows_held' | 'detail'>): string {
    const parts = [`Read ${run.rows_read}`, `wrote ${run.rows_written}`];
    if (run.rows_held > 0) parts.push(`held ${run.rows_held}`);
    const hidden = Number(run.detail?.groups_hidden ?? 0);
    const min = Number(run.detail?.min_households ?? 10);
    if (hidden > 0) parts.push(`${hidden} ${hidden === 1 ? 'group' : 'groups'} under ${min} households left out`);
    return parts.join(' · ');
}

// ---------- Downloads (analyst_downloads_phase86b) ----------

export type AnalystDataset = 'offer_facts' | 'price_observations' | 'store_usage_weekly' | 'price_trends_weekly';

export interface AnalystDownload {
    dataset: AnalystDataset;
    title: string;
    note: string;
    /** The columns, in order; an empty download still has its header. */
    columns: string[];
    /** How far back each choice reaches, in days. */
    choices: { days: number; label: string }[];
}

const RECENT = [
    { days: 30, label: '30 days' },
    { days: 90, label: '90 days' },
    { days: 365, label: 'A year' },
];
const WEEKLY = [
    { days: 91, label: '13 weeks' },
    { days: 364, label: '52 weeks' },
    { days: 3650, label: 'Everything kept' },
];

export const ANALYST_DOWNLOADS: AnalystDownload[] = [
    {
        dataset: 'offer_facts',
        title: 'Store and flyer offers',
        note: 'Shared feed offers and flyers read on a phone: store, branch city, state and ZIP, product, price and dates. No typed deals.',
        columns: ['source', 'store_name', 'branch_city', 'branch_state', 'branch_postal_code', 'product_name', 'item_key', 'price_cents', 'unit', 'starts_on', 'ends_on', 'seen_on'],
        choices: RECENT,
    },
    {
        dataset: 'price_observations',
        title: 'Observed offer prices',
        note: 'Every price seen from those sources, with its review status (ok, held or rejected).',
        columns: ['observed_on', 'source', 'store_name', 'branch_city', 'branch_state', 'branch_postal_code', 'item_key', 'product_name', 'unit', 'price_cents', 'quality'],
        choices: RECENT,
    },
    {
        dataset: 'store_usage_weekly',
        title: 'Store usage by week',
        note: 'Households and purchases per store, week and kind of item, in groups of 10 households or more.',
        columns: ['week_start', 'store_name', 'department', 'households', 'purchases'],
        choices: WEEKLY,
    },
    {
        dataset: 'price_trends_weekly',
        title: 'Price trends by week',
        note: 'Low, median and high price per store, item and unit each week: shared feeds always, households’ prices only in groups of 10 or more.',
        columns: ['week_start', 'store_name', 'item_key', 'unit', 'from_households', 'households', 'prices', 'low_cents', 'median_cents', 'high_cents', 'real_drops'],
        choices: WEEKLY,
    },
];

/**
 * One cell, quoted when it needs to be. A cell that starts with =, +, -, @, a
 * tab or a return is prefixed with ', so a spreadsheet shows a product name
 * from a flyer as text instead of running it as a formula.
 */
export function csvCell(value: unknown): string {
    if (value === null || value === undefined) return '';
    let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The rows as CSV with a header, one line each, Windows line endings for spreadsheets. */
export function toCsv(columns: string[], rows: Record<string, unknown>[]): string {
    const lines = [columns.join(','), ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(','))];
    return `${lines.join('\r\n')}\r\n`;
}

/** "veldrune-offer-facts-2026-12-11.csv". */
export function downloadName(dataset: AnalystDataset, day: string): string {
    return `veldrune-${dataset.replace(/_/g, '-')}-${day}.csv`;
}
