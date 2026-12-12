import * as Dialog from '@radix-ui/react-dialog';
import { useId, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, DialogCloseButton, Spinner } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { cn } from '../../../lib/cn';
import { addDays, formatMonthDay, localDay } from '../../../lib/dates';
import { formatCents } from '../../../lib/money';
import {
    changeText,
    offerPrice,
    plotPoints,
    PRICE_RANGES,
    readRange,
    RISE_PERCENT,
    seriesPaths,
    type PlotPoint,
    type PricePoint,
} from './offerMath';
import { reviewHeldPrice, useItemPriceHistory } from './offersApi';

interface PriceHistoryDialogProps {
    householdId: string;
    itemName: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Where focus goes back to when it closes, since it opens from code. */
    returnFocusTo?: string;
}

const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)'];
const WIDTH = 600;
const HEIGHT = 200;

function sourceWords(point: PricePoint): string {
    if (point.kind === 'purchase') return point.source === 'receipt' ? 'You paid (receipt)' : 'You paid';
    if (point.source === 'manual') return 'Deal typed in';
    if (point.source === 'flyer_upload') return 'Flyer';
    return 'Store feed';
}

/**
 * One item's prices over a chosen range (?prange=), drops and rises marked and
 * named, with the same numbers as a table and the household's held prices to
 * keep or drop. Opened from the price editor or the Offers tab.
 */
export function PriceHistoryDialog({ householdId, itemName, open, onOpenChange, returnFocusTo }: PriceHistoryDialogProps) {
    const [params, setParams] = useSearchParams();
    const days = readRange(params.get('prange'));
    const history = useItemPriceHistory(householdId, itemName, days, open);
    const today = localDay();

    function setRange(next: number) {
        const copy = new URLSearchParams(params);
        if (next === 90) copy.delete('prange');
        else copy.set('prange', String(next));
        setParams(copy, { replace: true });
    }

    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content
                    className="dialog price-history-dialog dialog--with-close"
                    onCloseAutoFocus={(event) => {
                        const target = returnFocusTo ? document.getElementById(returnFocusTo) : null;
                        if (target) {
                            event.preventDefault();
                            target.focus();
                        }
                    }}
                >
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Price history: {itemName}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Every price seen for this item: deals, flyers and what you paid. A drop is at least 10% under its
                        usual price; a rise is {RISE_PERCENT}% or more on the last one.
                    </Dialog.Description>

                    <div className="ad-departments" role="group" aria-label="Date range">
                        {PRICE_RANGES.map((range) => (
                            <button
                                key={range}
                                type="button"
                                className="ad-chip"
                                aria-pressed={range === days}
                                onClick={() => setRange(range)}
                            >
                                {range === 365 ? 'A year' : `${range} days`}
                            </button>
                        ))}
                    </div>
                    <p className="muted price-history__range">
                        {formatMonthDay(addDays(today, -days))} to {formatMonthDay(today)}
                    </p>

                    {history.error && <Alert tone="error">{history.error}</Alert>}
                    {history.loading && !history.data ? (
                        <div className="center">
                            <Spinner />
                        </div>
                    ) : (
                        <PriceHistoryBody
                            householdId={householdId}
                            itemName={itemName}
                            points={history.data ?? []}
                            today={today}
                            days={days}
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function PriceHistoryBody({
    householdId,
    itemName,
    points,
    today,
    days,
}: {
    householdId: string;
    itemName: string;
    points: PricePoint[];
    today: string;
    days: number;
}) {
    const held = points.filter((p) => p.quality === 'held');
    const accepted = points.filter((p) => p.quality === 'ok');
    const [reviewError, setReviewError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    async function review(point: PricePoint, decision: 'ok' | 'rejected') {
        setReviewError(null);
        try {
            await reviewHeldPrice(householdId, point, decision);
            setNotice(decision === 'ok' ? 'Kept. It joins the chart within the hour.' : 'Dropped. It stays out of the chart.');
        } catch (err) {
            setReviewError(getErrorMessage(err));
        }
    }

    return (
        <>
            {accepted.length === 0 ? (
                <p className="empty-line">
                    No prices for {itemName} in this range yet. They appear as deals are added and as items are checked off
                    with a price.
                </p>
            ) : (
                <PriceChart points={accepted} today={today} days={days} itemName={itemName} />
            )}

            {held.length > 0 && (
                <section className="section price-history__held" aria-labelledby="held-prices-title">
                    <h3 className="section-head__title" id="held-prices-title">
                        Waiting for a look
                    </h3>
                    <p className="muted">
                        These moved so far that they're kept out of the chart until someone in the household says they're right.
                    </p>
                    {reviewError && <Alert tone="error">{reviewError}</Alert>}
                    {notice && <Alert tone="success">{notice}</Alert>}
                    <ul className="list-reset price-history__held-list">
                        {held.map((p) => (
                            <li key={p.observation_id}>
                                <span>
                                    <strong className="figure">{offerPrice(p)}</strong> at {p.store_name ?? 'a store'} ·{' '}
                                    {formatMonthDay(p.observed_on)} · {sourceWords(p)}
                                </span>
                                <span className="row">
                                    <Button size="sm" variant="secondary" onClick={() => void review(p, 'ok')}>
                                        Keep
                                    </Button>
                                    <Button size="sm" variant="ghost" onClick={() => void review(p, 'rejected')}>
                                        Drop
                                    </Button>
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </>
    );
}

function pointLabel(p: PlotPoint): string {
    const parts = [`${formatMonthDay(p.point.observed_on)}: ${offerPrice(p.point)}`, `at ${p.point.store_name ?? 'a store'}`, sourceWords(p.point)];
    if (p.point.previous_cents !== null && p.point.previous_cents !== p.point.price_cents) {
        parts.push(changeText({ ...p.point, previous_cents: p.point.previous_cents }));
    }
    if (p.mark === 'drop') parts.push('a real drop');
    if (p.mark === 'rise') parts.push('a rise');
    return parts.join(', ');
}

/** The line chart: one line per store and unit, a marker and a word on each drop and rise. */
function PriceChart({ points, today, days, itemName }: { points: PricePoint[]; today: string; days: number; itemName: string }) {
    const [active, setActive] = useState<number | null>(null);
    const [asTable, setAsTable] = useState(false);
    const tableId = useId();
    const { plotted, top } = plotPoints(points, today, days, WIDTH, HEIGHT);
    const paths = seriesPaths(plotted);
    const colorOf = new Map(paths.map((p, i) => [p.key, COLORS[i % COLORS.length]]));
    const keyOf = (p: PlotPoint) => `${p.point.store_name ?? ''}|${p.point.unit}|${p.point.kind}`;
    const shown = plotted.find((p) => p.point.observation_id === active);
    const drops = plotted.filter((p) => p.mark === 'drop').length;
    const rises = plotted.filter((p) => p.mark === 'rise').length;

    return (
        <figure className="chart price-chart">
            <div className="chart__head">
                <figcaption className="chart__title">
                    {itemName}: {plotted.length} {plotted.length === 1 ? 'price' : 'prices'}
                    {drops > 0 && `, ${drops} ${drops === 1 ? 'drop' : 'drops'}`}
                    {rises > 0 && `, ${rises} ${rises === 1 ? 'rise' : 'rises'}`}
                </figcaption>
                {paths.length > 1 && (
                    <ul className="list-reset chart__legend" aria-label="Legend">
                        {paths.map((p) => (
                            <li key={p.key}>
                                <span className="chart__swatch" style={{ background: colorOf.get(p.key) }} aria-hidden="true" />
                                {p.label}
                            </li>
                        ))}
                    </ul>
                )}
                <button
                    type="button"
                    className="text-button"
                    aria-controls={tableId}
                    aria-expanded={asTable}
                    onClick={() => setAsTable((v) => !v)}
                >
                    {asTable ? 'Show chart' : 'Show as table'}
                </button>
            </div>

            {asTable ? (
                <table className="spend-table" id={tableId}>
                    <thead>
                        <tr>
                            <th scope="col">Day</th>
                            <th scope="col">Where</th>
                            <th scope="col" className="spend-table__num">Price</th>
                            <th scope="col">Change</th>
                        </tr>
                    </thead>
                    <tbody>
                        {[...plotted].reverse().map((p) => (
                            <tr key={p.point.observation_id}>
                                <th scope="row">{formatMonthDay(p.point.observed_on)}</th>
                                <td>
                                    {p.point.store_name ?? 'A store'} · {sourceWords(p.point)}
                                </td>
                                <td className="spend-table__num">{offerPrice(p.point)}</td>
                                <td>
                                    {p.point.previous_cents !== null && p.point.previous_cents !== p.point.price_cents
                                        ? changeText({ ...p.point, previous_cents: p.point.previous_cents })
                                        : 'First seen or unchanged'}
                                    {p.mark === 'drop' && ' · Real drop'}
                                    {p.mark === 'rise' && ' · Rise'}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            ) : (
                <>
                    <p className="chart__readout" aria-live="polite">
                        {shown ? (
                            <span>{pointLabel(shown)}</span>
                        ) : (
                            <span className="muted">Point at or tab to a price to see it.</span>
                        )}
                    </p>
                    <div className="price-chart__plot">
                        {/* Gridlines and their prices: HTML, so the text keeps its size on a phone */}
                        <div className="price-chart__grid" aria-hidden="true">
                            {[1, 0.5, 0].map((f) => (
                                <span key={f} style={{ top: `${(1 - f) * 100}%` }}>
                                    <span className="price-chart__tick">{formatCents(Math.round(top * f))}</span>
                                </span>
                            ))}
                        </div>
                        <svg className="price-chart__lines" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
                            {paths.map((p) => (
                                <path key={p.key} d={p.d} stroke={colorOf.get(p.key)} vectorEffect="non-scaling-stroke" />
                            ))}
                        </svg>
                        {plotted.map((p) => (
                            <span
                                key={p.point.observation_id}
                                className={cn(
                                    'price-chart__point',
                                    active === p.point.observation_id && 'price-chart__point--active',
                                    p.mark && `price-chart__point--${p.mark}`,
                                )}
                                style={{
                                    left: `${(p.x / WIDTH) * 100}%`,
                                    top: `${(p.y / HEIGHT) * 100}%`,
                                    ['--point-color' as string]: colorOf.get(keyOf(p)),
                                }}
                                tabIndex={0}
                                role="img"
                                aria-label={pointLabel(p)}
                                onPointerEnter={() => setActive(p.point.observation_id)}
                                onPointerLeave={() => setActive(null)}
                                onFocus={() => setActive(p.point.observation_id)}
                                onBlur={() => setActive(null)}
                            >
                                {p.mark && (
                                    <span className="price-chart__mark" aria-hidden="true">
                                        {p.mark === 'drop' ? 'Drop' : 'Rise'}
                                    </span>
                                )}
                            </span>
                        ))}
                    </div>
                    <div className="price-chart__x" aria-hidden="true">
                        <span>{formatMonthDay(addDays(today, -days))}</span>
                        <span>Today</span>
                    </div>
                </>
            )}
        </figure>
    );
}
