import { describe, expect, it } from 'vitest';
import {
    changeText,
    currentOffers,
    dueSoon,
    dueText,
    groupByStore,
    niceTop,
    offerDates,
    offerPrice,
    plotPoints,
    pointMark,
    readRange,
    searchOffers,
    seriesPaths,
    type Offer,
    type PricePoint,
    type PurchaseTrend,
} from './offerMath';

const TODAY = '2026-12-10';

function offer(over: Partial<Offer>): Offer {
    return {
        id: 'o',
        household_id: 'h',
        source: 'manual',
        retail_store_id: null,
        store_label: 'Kroger',
        product_name: 'Milk',
        item_key: 'milk',
        price_cents: 299,
        unit: 'each',
        starts_on: null,
        ends_on: '2026-12-16',
        upload_id: null,
        created_by: 'p1',
        ...over,
    };
}

function point(over: Partial<PricePoint>): PricePoint {
    return {
        observation_id: 1,
        observed_on: TODAY,
        kind: 'offer',
        source: 'manual',
        store_name: 'Kroger',
        unit: 'each',
        price_cents: 300,
        previous_cents: null,
        change_percent: null,
        real_drop: false,
        quality: 'ok',
        quality_reason: null,
        ...over,
    };
}

describe('offers', () => {
    it('keeps current and coming offers and drops ended ones', () => {
        const list = [offer({ id: 'a', ends_on: '2026-12-09' }), offer({ id: 'b', ends_on: TODAY }), offer({ id: 'c', ends_on: null })];
        expect(currentOffers(list, TODAY).map((o) => o.id)).toEqual(['b', 'c']);
    });

    it('groups by store, in order', () => {
        const groups = groupByStore([
            offer({ id: 'a', store_label: 'Walmart', product_name: 'Eggs' }),
            offer({ id: 'b', store_label: 'ALDI', product_name: 'Milk' }),
            offer({ id: 'c', store_label: 'Walmart', product_name: 'Bread' }),
        ]);
        expect(groups.map((g) => [g.label, g.offers.map((o) => o.id)])).toEqual([
            ['ALDI', ['b']],
            ['Walmart', ['c', 'a']],
        ]);
    });

    it('searches product and store by every word', () => {
        const list = [offer({ id: 'a', product_name: 'Whole milk' }), offer({ id: 'b', product_name: 'Oat milk', store_label: 'ALDI' })];
        expect(searchOffers(list, 'milk aldi').map((o) => o.id)).toEqual(['b']);
        expect(searchOffers(list, '  ').length).toBe(2);
    });

    it('reads a price and its dates', () => {
        expect(offerPrice({ price_cents: 199, unit: 'lb' })).toBe('$1.99 / lb');
        expect(offerPrice({ price_cents: 349, unit: 'each' })).toBe('$3.49');
        expect(offerDates({ starts_on: null, ends_on: TODAY }, TODAY)).toBe('Ends today');
        expect(offerDates({ starts_on: null, ends_on: '2026-12-11' }, TODAY)).toBe('Ends tomorrow');
        expect(offerDates({ starts_on: null, ends_on: '2026-12-16' }, TODAY)).toBe('Until Dec 16');
        expect(offerDates({ starts_on: '2026-12-12', ends_on: '2026-12-18' }, TODAY)).toBe('From Dec 12 to Dec 18');
    });

    it('says which way a price moved', () => {
        expect(changeText({ previous_cents: 299, price_cents: 249, change_percent: -16.7 })).toBe('Down 17% from $2.99');
        expect(changeText({ previous_cents: 349, price_cents: 367, change_percent: 5.2 })).toBe('Up 5% from $3.49');
    });
});

describe('what is due', () => {
    const trends: PurchaseTrend[] = [
        { item_key: 'milk', item_name: 'Milk', times_bought: 6, average_gap_days: 7, last_bought: '2026-12-03', next_likely: '2026-12-10' },
        { item_key: 'egg', item_name: 'Eggs', times_bought: 3, average_gap_days: 14, last_bought: '2026-11-20', next_likely: '2026-12-04' },
        { item_key: 'rice', item_name: 'Rice', times_bought: 2, average_gap_days: 60, last_bought: '2026-11-01', next_likely: '2026-12-31' },
    ];

    it('lists what is due within a week, soonest first', () => {
        expect(dueSoon(trends, TODAY).map((t) => t.item_name)).toEqual(['Eggs', 'Milk']);
    });

    it('says when in words', () => {
        expect(dueText(TODAY, TODAY)).toBe('Due today');
        expect(dueText('2026-12-04', TODAY)).toBe('6 days overdue');
        expect(dueText('2026-12-11', TODAY)).toBe('In 1 day');
    });
});

describe('the price chart', () => {
    it('reads the range from the address, 90 days by default', () => {
        expect(readRange('30')).toBe(30);
        expect(readRange('45')).toBe(90);
        expect(readRange(null)).toBe(90);
    });

    it('marks real drops and rises of 10% or more, never a held price', () => {
        expect(pointMark(point({ real_drop: true }))).toBe('drop');
        expect(pointMark(point({ change_percent: 12 }))).toBe('rise');
        expect(pointMark(point({ change_percent: 5 }))).toBeNull();
        expect(pointMark(point({ change_percent: 50, quality: 'held' }))).toBeNull();
    });

    it('rounds the top of the axis', () => {
        expect(niceTop(349)).toBe(500);
        expect(niceTop(199)).toBe(200);
        expect(niceTop(0)).toBe(100);
    });

    it('places prices by day and cents, leaving held ones off', () => {
        const { plotted, top } = plotPoints(
            [
                point({ observation_id: 1, observed_on: '2026-09-11', price_cents: 400 }),
                point({ observation_id: 2, observed_on: TODAY, price_cents: 200 }),
                point({ observation_id: 3, observed_on: TODAY, price_cents: 900, quality: 'held' }),
            ],
            TODAY,
            90,
            300,
            100,
        );
        expect(top).toBe(500);
        expect(plotted.map((p) => [p.x, p.y])).toEqual([
            [0, 20],
            [300, 60],
        ]);
    });

    it('draws one line per store and unit', () => {
        const { plotted } = plotPoints(
            [
                point({ observation_id: 1, observed_on: '2026-12-01', store_name: 'Kroger' }),
                point({ observation_id: 2, observed_on: '2026-12-05', store_name: 'Kroger' }),
                point({ observation_id: 3, observed_on: '2026-12-05', store_name: 'ALDI', kind: 'purchase' }),
            ],
            TODAY,
            30,
            300,
            100,
        );
        const paths = seriesPaths(plotted);
        expect(paths.map((p) => p.label)).toEqual(['Kroger', 'ALDI (you paid)']);
        expect(paths[0].d.startsWith('M')).toBe(true);
        expect(paths[0].d).toContain('L');
    });
});
