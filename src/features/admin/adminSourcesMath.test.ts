import { describe, expect, it } from 'vitest';
import {
    activityOf,
    approvalOf,
    cacheOf,
    groupByKind,
    householdsOf,
    keyOf,
    statusOf,
    totalsOf,
} from './adminSourcesMath';
import type { AdminDataSource } from './adminSourcesApi';

function source(patch: Partial<AdminDataSource> = {}): AdminDataSource {
    return {
        key: 'osm',
        kind: 'store_locator',
        label: 'Stores near you',
        provider: 'OpenStreetMap (Overpass API)',
        used_for: 'Our stores',
        license: 'ODbL 1.0',
        license_url: 'https://www.openstreetmap.org/copyright',
        attribution_text: '© OpenStreetMap contributors',
        attribution_url: 'https://www.openstreetmap.org/copyright',
        caching_max_days: null,
        display_rules: 'Credit under every store list.',
        leaves_veldrune: 'The ZIP.',
        requires_key: false,
        secret_names: [],
        paid: false,
        approved: true,
        approved_on: '2026-12-07',
        notes: null,
        last_run_at: null,
        last_finished_at: null,
        last_offers_found: null,
        last_error: null,
        runs_7d: 0,
        failed_7d: 0,
        households_7d: null,
        households_suppressed: false,
        offers_current: 0,
        areas_kept: null,
        last_fetched_at: null,
        ...patch,
    };
}

describe('statusOf', () => {
    it('never calls an unapproved source in use, whatever it has done', () => {
        const flipp = source({ key: 'flipp', kind: 'deals', approved: false, runs_7d: 400, last_run_at: '2026-12-10T00:00:00Z' });
        expect(statusOf(flipp)).toEqual({ tone: 'bad', label: 'Not approved' });
    });

    it('says ready, not in use, until a store look has happened', () => {
        expect(statusOf(source()).label).toBe('Ready, no look yet');
        expect(statusOf(source({ last_fetched_at: '2026-12-09T00:00:00Z' }))).toEqual({ tone: 'good', label: 'In use' });
    });

    it('tells an approved offer adapter with no runs apart from one running', () => {
        const idle = source({ key: 'manual', kind: 'offers' });
        expect(statusOf(idle).label).toBe('Ready, no run yet');
        expect(statusOf({ ...idle, last_run_at: '2026-12-10T00:00:00Z' }).label).toBe('In use');
    });
});

describe('terms lines', () => {
    it('reads the stated cap, and says plainly when the terms state none', () => {
        expect(cacheOf(source())).toBe('No stated cap');
        expect(cacheOf(source({ caching_max_days: 0 }))).toBe('Not to be kept');
        expect(cacheOf(source({ caching_max_days: 1 }))).toBe('Kept up to 1 day');
        expect(cacheOf(source({ caching_max_days: 30 }))).toBe('Kept up to 30 days');
    });

    it('names the secrets a source needs, never a value', () => {
        expect(keyOf(source())).toBe('No key needed');
        expect(keyOf(source({ requires_key: true, secret_names: ['KROGER_CLIENT_ID', 'KROGER_CLIENT_SECRET'] }))).toBe(
            'Needs KROGER_CLIENT_ID, KROGER_CLIENT_SECRET',
        );
    });

    it('shows approval with its date, and does not dress up a refusal', () => {
        expect(approvalOf(source())).toBe('Terms approved Dec 7, 2026');
        expect(approvalOf(source({ approved: false, approved_on: null }))).toContain('Not approved');
    });
});

describe('activity and reach', () => {
    it('counts kept places and their age for the store directory', () => {
        expect(activityOf(source())).toBe('No place kept yet.');
        expect(activityOf(source({ areas_kept: 3, last_fetched_at: '2026-12-09T00:00:00Z' }))).toBe(
            '3 places kept · last looked up Dec 9',
        );
        expect(activityOf(source({ areas_kept: 1, last_fetched_at: '2026-12-09T00:00:00Z' }))).toContain('1 place kept');
    });

    it('says nothing ran, rather than showing a zero as a healthy figure', () => {
        expect(activityOf(source({ key: 'manual', kind: 'offers' }))).toBe('No run yet.');
    });

    it('reports offer runs with their failures and live offers', () => {
        const manual = source({
            key: 'manual',
            kind: 'offers',
            last_run_at: '2026-12-10T00:00:00Z',
            last_offers_found: 12,
            runs_7d: 31,
            failed_7d: 1,
            offers_current: 208,
        });
        expect(activityOf(manual)).toBe('31 runs in 7 days, 1 failed · 12 found last time · 208 live');
    });

    it('holds household counts to the platform minimum', () => {
        expect(householdsOf(source())).toBe('No household runs');
        expect(householdsOf(source({ households_suppressed: true }))).toBe('Fewer than 10 households');
        expect(householdsOf(source({ households_7d: 14 }))).toBe('14 households');
    });
});

describe('grouping and totals', () => {
    const rows = [
        source({ key: 'osm' }),
        source({ key: 'nominatim', kind: 'geocode', label: 'ZIP and place lookup' }),
        source({ key: 'licensed', kind: 'offers', label: 'Store feed', approved: false, requires_key: true }),
        source({ key: 'manual', kind: 'offers', label: 'Typed in' }),
    ];

    it('keeps the reading order and sorts inside a group', () => {
        const groups = groupByKind(rows);
        expect(groups.map((g) => g.kind)).toEqual(['store_locator', 'geocode', 'offers']);
        // By label, so "Store feed" reads before "Typed in"
        expect(groups[2].rows.map((r) => r.key)).toEqual(['licensed', 'manual']);
    });

    it('leaves out a kind with nothing in it', () => {
        expect(groupByKind([source()]).map((g) => g.kind)).toEqual(['store_locator']);
    });

    it('counts what is registered, approved, refused and needing a key', () => {
        expect(totalsOf(rows)).toEqual({ registered: 4, approved: 3, unapproved: 1, needKey: 1 });
    });
});
