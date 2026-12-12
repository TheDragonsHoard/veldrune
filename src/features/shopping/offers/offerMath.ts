import { addDays, daysBetween, formatMonthDay } from '../../../lib/dates';
import { formatCents } from '../../../lib/money';

/*
  The Offers tab's rules, kept free of the database so offerMath.test.ts can
  load them: which offers are current, how they group and read, what moved,
  what's due, and the price chart's geometry.
*/

/** An offer as the tab reads it (offers_phase82). */
export interface Offer {
    id: string;
    household_id: string | null;
    source: string;
    retail_store_id: string | null;
    store_label: string | null;
    product_name: string;
    item_key: string;
    price_cents: number;
    unit: string;
    starts_on: string | null;
    ends_on: string | null;
    upload_id: string | null;
    created_by: string | null;
}

/** A change in a price, as price_changes() returns it. */
export interface PriceChange {
    observation_id: number;
    item_key: string;
    product_name: string;
    store_name: string | null;
    unit: string;
    kind: string;
    previous_cents: number;
    price_cents: number;
    change_cents: number;
    change_percent: number | null;
    observed_on: string;
    real_drop: boolean;
}

/** An item the household buys again and again, as purchase_trends() returns it. */
export interface PurchaseTrend {
    item_key: string;
    item_name: string;
    times_bought: number;
    average_gap_days: number;
    last_bought: string;
    next_likely: string;
}

/** One point on an item's price chart, as item_price_history() returns it. */
export interface PricePoint {
    observation_id: number;
    observed_on: string;
    kind: string;
    source: string;
    store_name: string | null;
    unit: string;
    price_cents: number;
    previous_cents: number | null;
    change_percent: number | null;
    real_drop: boolean;
    quality: 'ok' | 'held';
    quality_reason: string | null;
}

/** The list's price button id, so a dialog opened from its editor can give focus back to it. */
export function priceButtonId(itemId: string): string {
    return `price-button-${itemId}`;
}

/** Offers still good today or starting later (ended ones are history). */
export function currentOffers(offers: Offer[], today: string): Offer[] {
    return offers.filter((o) => !o.ends_on || o.ends_on >= today);
}

export function storeName(offer: Offer): string {
    return offer.store_label ?? 'A store';
}

export interface OfferGroup {
    key: string;
    label: string;
    offers: Offer[];
}

/** One group per store, stores and products in alphabetical order. */
export function groupByStore(offers: Offer[]): OfferGroup[] {
    const groups = new Map<string, OfferGroup>();
    for (const offer of offers) {
        const label = storeName(offer);
        const key = offer.retail_store_id ?? label.toLowerCase();
        const group = groups.get(key) ?? { key, label, offers: [] };
        group.offers.push(offer);
        groups.set(key, group);
    }
    return [...groups.values()]
        .map((g) => ({ ...g, offers: [...g.offers].sort((a, b) => a.product_name.localeCompare(b.product_name)) }))
        .sort((a, b) => a.label.localeCompare(b.label));
}

/** Offers whose product or store has every word typed, in any order. */
export function searchOffers(offers: Offer[], query: string): Offer[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return offers;
    return offers.filter((o) => {
        const text = `${o.product_name} ${o.store_label ?? ''}`.toLowerCase();
        return words.every((w) => text.includes(w));
    });
}

/** "$1.99 / lb", or "$3.49" for each. */
export function offerPrice(offer: { price_cents: number; unit: string }): string {
    return offer.unit === 'each' ? formatCents(offer.price_cents) : `${formatCents(offer.price_cents)} / ${offer.unit}`;
}

/** When an offer runs, in words: "Ends today", "Until Dec 16", "From Dec 12 to Dec 18". */
export function offerDates(offer: Pick<Offer, 'starts_on' | 'ends_on'>, today: string): string {
    if (offer.starts_on && offer.starts_on > today) {
        return offer.ends_on
            ? `From ${formatMonthDay(offer.starts_on)} to ${formatMonthDay(offer.ends_on)}`
            : `From ${formatMonthDay(offer.starts_on)}`;
    }
    if (!offer.ends_on) return 'No end date';
    if (offer.ends_on === today) return 'Ends today';
    if (offer.ends_on === addDays(today, 1)) return 'Ends tomorrow';
    return `Until ${formatMonthDay(offer.ends_on)}`;
}

/** Where an offer came from, in words. */
export function sourceLabel(source: string): string {
    if (source === 'manual') return 'Typed in';
    if (source === 'flyer_upload') return 'From a flyer';
    return 'Store feed';
}

/** "Down 17% from $2.99" or "Up 5% from $3.49". */
export function changeText(change: Pick<PriceChange, 'previous_cents' | 'price_cents' | 'change_percent'>): string {
    const direction = change.price_cents < change.previous_cents ? 'Down' : 'Up';
    const percent = change.change_percent === null ? '' : ` ${Math.abs(Math.round(change.change_percent))}%`;
    return `${direction}${percent} from ${formatCents(change.previous_cents)}`;
}

/** Items the household usually buys that are due within the days given, soonest first. */
export function dueSoon(trends: PurchaseTrend[], today: string, days = 7): PurchaseTrend[] {
    return trends
        .filter((t) => daysBetween(today, t.next_likely) <= days)
        .sort((a, b) => a.next_likely.localeCompare(b.next_likely) || a.item_name.localeCompare(b.item_name));
}

/** "Due today", "3 days overdue", "In 4 days". */
export function dueText(nextLikely: string, today: string): string {
    const days = daysBetween(today, nextLikely);
    if (days === 0) return 'Due today';
    if (days < 0) return `${-days} day${days === -1 ? '' : 's'} overdue`;
    return `In ${days} day${days === 1 ? '' : 's'}`;
}

/** The chart's date ranges, in days. */
export const PRICE_RANGES = [30, 90, 180, 365] as const;
export type PriceRange = (typeof PRICE_RANGES)[number];

export function readRange(value: string | null): PriceRange {
    const days = Number(value);
    return (PRICE_RANGES as readonly number[]).includes(days) ? (days as PriceRange) : 90;
}

/** A rise worth naming on the chart: at least this share up on the last price. */
export const RISE_PERCENT = 10;

export type PointMark = 'drop' | 'rise' | null;

/** A drop is the history's real drop; a rise is a change of RISE_PERCENT or more. */
export function pointMark(point: Pick<PricePoint, 'real_drop' | 'change_percent' | 'quality'>): PointMark {
    if (point.quality !== 'ok') return null;
    if (point.real_drop) return 'drop';
    if (point.change_percent !== null && point.change_percent >= RISE_PERCENT) return 'rise';
    return null;
}

export interface PlotPoint {
    point: PricePoint;
    x: number;
    y: number;
    mark: PointMark;
}

/** Round number for the top of the price axis: 1, 2, 2.5 or 5 times a power of ten. */
export function niceTop(cents: number): number {
    if (cents <= 0) return 100;
    const power = 10 ** Math.floor(Math.log10(cents));
    for (const step of [1, 2, 2.5, 5, 10]) if (step * power >= cents) return step * power;
    return 10 * power;
}

/**
 * Where each accepted price sits in a width-by-height box: days run left to
 * right from the range's first day to today, cents bottom (0) to top.
 */
export function plotPoints(points: PricePoint[], today: string, days: number, width: number, height: number): {
    plotted: PlotPoint[];
    top: number;
} {
    const accepted = points.filter((p) => p.quality === 'ok');
    const top = niceTop(Math.max(0, ...accepted.map((p) => p.price_cents)));
    const from = addDays(today, -days);
    const plotted = accepted
        .slice()
        .sort((a, b) => a.observed_on.localeCompare(b.observed_on) || a.observation_id - b.observation_id)
        .map((point) => ({
            point,
            x: Math.round((Math.max(0, Math.min(days, daysBetween(from, point.observed_on))) / days) * width * 10) / 10,
            y: Math.round((height - (point.price_cents / top) * height) * 10) / 10,
            mark: pointMark(point),
        }));
    return { plotted, top };
}

/** Each series' line, one per store, unit and source, as SVG path data. */
export function seriesPaths(plotted: PlotPoint[]): { key: string; label: string; d: string }[] {
    const series = new Map<string, { label: string; points: PlotPoint[] }>();
    for (const p of plotted) {
        const key = `${p.point.store_name ?? ''}|${p.point.unit}|${p.point.kind}`;
        const label = `${p.point.store_name ?? 'A store'}${p.point.unit === 'each' ? '' : `, ${p.point.unit}`}${p.point.kind === 'purchase' ? ' (you paid)' : ''}`;
        const entry = series.get(key) ?? { label, points: [] };
        entry.points.push(p);
        series.set(key, entry);
    }
    return [...series.entries()].map(([key, s]) => ({
        key,
        label: s.label,
        d: s.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' '),
    }));
}
