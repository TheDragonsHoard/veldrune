import { formatMonthDay, formatMonthDayYear } from '../../lib/dates';
import type { AdminDataSource, DataSourceKind } from './adminSourcesApi';

/*
  The admin Sources page's rules, kept free of the database so
  adminSourcesMath.test.ts can load them: how a source groups, what its status
  reads, and how its terms and facts become one line each.

  The important one is statusOf(): "In use" is a claim about runs, so it is only
  made when a run exists. An approved source that has never run says so instead
  of looking healthy.
*/

export const KIND_ORDER: DataSourceKind[] = ['store_locator', 'geocode', 'offers', 'deals'];

export const KIND_LABELS: Record<DataSourceKind, string> = {
    store_locator: 'Finding stores',
    geocode: 'Turning a place into a point',
    offers: 'Deals from a member',
    deals: 'Store prices and flyers',
};

export interface KindGroup {
    kind: DataSourceKind;
    label: string;
    rows: AdminDataSource[];
}

/** One group per kind, in reading order; an empty kind is left out. */
export function groupByKind(rows: AdminDataSource[]): KindGroup[] {
    const groups: KindGroup[] = [];
    for (const kind of KIND_ORDER) {
        const mine = rows.filter((row) => row.kind === kind).sort((a, b) => a.label.localeCompare(b.label));
        if (mine.length > 0) groups.push({ kind, label: KIND_LABELS[kind], rows: mine });
    }
    return groups;
}

export interface SourceStatus {
    tone: 'good' | 'bad' | 'quiet';
    label: string;
}

/**
 * A source's state in two words. An unapproved source is "Not approved"
 * whatever else is true of it, since nothing should be running.
 */
export function statusOf(source: AdminDataSource): SourceStatus {
    if (!source.approved) return { tone: 'bad', label: 'Not approved' };
    if (source.kind === 'store_locator') {
        return source.last_fetched_at
            ? { tone: 'good', label: 'In use' }
            : { tone: 'quiet', label: 'Ready, no look yet' };
    }
    if (source.kind === 'offers') {
        return source.last_run_at ? { tone: 'good', label: 'In use' } : { tone: 'quiet', label: 'Ready, no run yet' };
    }
    return { tone: 'good', label: 'In use' };
}

/** "Approved Dec 7, 2026", or that it is not. */
export function approvalOf(source: AdminDataSource): string {
    if (!source.approved) return 'Not approved: nothing should be running from it';
    return source.approved_on ? `Terms approved ${formatMonthDayYear(source.approved_on)}` : 'Terms approved';
}

/** The caching cap as the terms state it, never as the app's own choice. */
export function cacheOf(source: AdminDataSource): string {
    if (source.caching_max_days === null) return 'No stated cap';
    if (source.caching_max_days === 0) return 'Not to be kept';
    return `Kept up to ${source.caching_max_days} ${source.caching_max_days === 1 ? 'day' : 'days'}`;
}

/** What has actually happened, or plainly that nothing has. */
export function activityOf(source: AdminDataSource): string {
    if (source.kind === 'store_locator') {
        const places = source.areas_kept ?? 0;
        if (places === 0) return 'No place kept yet.';
        const where = source.last_fetched_at ? ` · last looked up ${formatMonthDay(source.last_fetched_at)}` : '';
        return `${places} ${places === 1 ? 'place' : 'places'} kept${where}`;
    }
    if (source.kind === 'offers') {
        if (!source.last_run_at) return 'No run yet.';
        const failed = source.failed_7d > 0 ? `, ${source.failed_7d} failed` : '';
        const found = source.last_offers_found === null ? '' : ` · ${source.last_offers_found} found last time`;
        return `${source.runs_7d} ${source.runs_7d === 1 ? 'run' : 'runs'} in 7 days${failed}${found} · ${source.offers_current} live`;
    }
    if (source.kind === 'geocode') return 'Used through the ZIP lookup; not counted on its own.';
    return 'Runs are recorded by its own job, not counted here.';
}

/** How many households, or the platform's minimum when the group is smaller. */
export function householdsOf(source: AdminDataSource): string {
    if (source.households_7d === null) {
        return source.households_suppressed ? 'Fewer than 10 households' : 'No household runs';
    }
    return `${source.households_7d} households`;
}

/** Which Supabase secret a source needs, by name only. */
export function keyOf(source: AdminDataSource): string {
    if (!source.requires_key) return 'No key needed';
    if (source.secret_names.length === 0) return 'A key is needed';
    return `Needs ${source.secret_names.join(', ')}`;
}

export interface SourceTotals {
    registered: number;
    approved: number;
    unapproved: number;
    needKey: number;
}

export function totalsOf(rows: AdminDataSource[]): SourceTotals {
    return {
        registered: rows.length,
        approved: rows.filter((row) => row.approved).length,
        unapproved: rows.filter((row) => !row.approved).length,
        needKey: rows.filter((row) => row.requires_key).length,
    };
}
