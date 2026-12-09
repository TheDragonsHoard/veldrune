import { useId, useState } from 'react';
import { cn } from '../../lib/cn';
import { formatCents } from '../shopping/money';

/*
  Trend charts, following the dataviz rules: thin bars from a shared baseline
  with rounded value ends, a 2px gap between stacked parts, recessive gridlines,
  a legend for two or more series, a hover or focus readout on every bar, and a
  table of the same numbers one tap away. Colours are the --chart-* tokens, in order.
*/

export interface Series {
    key: string;
    label: string;
    /** A CSS colour, normally var(--chart-1) and on. */
    color: string;
}

export interface StackedColumn {
    key: string;
    label: string;
    /** The longer name for readouts and the table, e.g. "December 2026". */
    longLabel: string;
    values: Record<string, number>;
}

/** Round number for the top gridline: 1, 2 or 5 times a power of ten. */
function niceMax(value: number): number {
    if (value <= 0) return 100;
    const power = 10 ** Math.floor(Math.log10(value));
    for (const step of [1, 2, 5, 10]) if (step * power >= value) return step * power;
    return 10 * power;
}

function shortMoney(cents: number): string {
    const dollars = cents / 100;
    if (dollars >= 1000) return `$${Math.round(dollars / 100) / 10}k`;
    return `$${Math.round(dollars)}`;
}

interface StackedColumnsProps {
    title: string;
    series: Series[];
    columns: StackedColumn[];
}

/** Columns made of stacked parts, such as each month's shopping and bills. */
export function StackedColumns({ title, series, columns }: StackedColumnsProps) {
    const [active, setActive] = useState<string | null>(null);
    const [asTable, setAsTable] = useState(false);
    const tableId = useId();
    const totals = columns.map((c) => series.reduce((sum, s) => sum + (c.values[s.key] ?? 0), 0));
    const top = niceMax(Math.max(...totals, 0));
    const shown = columns.find((c) => c.key === active);

    return (
        <figure className="chart">
            <div className="chart__head">
                <figcaption className="chart__title">{title}</figcaption>
                {series.length > 1 && (
                    <ul className="list-reset chart__legend" aria-label="Legend">
                        {series.map((s) => (
                            <li key={s.key}>
                                <span className="chart__swatch" style={{ background: s.color }} aria-hidden="true" />
                                {s.label}
                            </li>
                        ))}
                    </ul>
                )}
                <button type="button" className="text-button" aria-controls={tableId} aria-expanded={asTable} onClick={() => setAsTable((v) => !v)}>
                    {asTable ? 'Show chart' : 'Show as table'}
                </button>
            </div>

            {asTable ? (
                <table className="spend-table" id={tableId}>
                    <thead>
                        <tr>
                            <th scope="col">Month</th>
                            {series.map((s) => (
                                <th key={s.key} scope="col" className="spend-table__num">
                                    {s.label}
                                </th>
                            ))}
                            <th scope="col" className="spend-table__num">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        {columns.map((c, i) => (
                            <tr key={c.key}>
                                <th scope="row">{c.longLabel}</th>
                                {series.map((s) => (
                                    <td key={s.key} className="spend-table__num">
                                        {formatCents(c.values[s.key] ?? 0)}
                                    </td>
                                ))}
                                <td className="spend-table__num">{formatCents(totals[i])}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            ) : (
                <>
                    {/* The readout for the bar under the finger, pointer or keyboard focus */}
                    <p className="chart__readout" aria-live="polite">
                        {shown ? (
                            <>
                                <strong>{shown.longLabel}</strong>
                                {series.map((s) => (
                                    <span key={s.key}>
                                        <span className="chart__swatch" style={{ background: s.color }} aria-hidden="true" />
                                        {s.label} {formatCents(shown.values[s.key] ?? 0)}
                                    </span>
                                ))}
                                <span>Total {formatCents(series.reduce((sum, s) => sum + (shown.values[s.key] ?? 0), 0))}</span>
                            </>
                        ) : (
                            <span className="muted">Point at or tab to a month to see its numbers.</span>
                        )}
                    </p>
                    <div className="chart__plot" style={{ ['--columns' as string]: columns.length }}>
                        <div className="chart__grid" aria-hidden="true">
                            {[1, 0.5, 0].map((f) => (
                                <span key={f} style={{ bottom: `${f * 100}%` }}>
                                    <span className="chart__tick">{shortMoney(top * f)}</span>
                                </span>
                            ))}
                        </div>
                        <div className="chart__columns">
                            {columns.map((c, i) => (
                                <div
                                    key={c.key}
                                    className={cn('chart__column', active === c.key && 'chart__column--active')}
                                    tabIndex={0}
                                    role="img"
                                    aria-label={`${c.longLabel}: ${series.map((s) => `${s.label} ${formatCents(c.values[s.key] ?? 0)}`).join(', ')}, total ${formatCents(totals[i])}`}
                                    onPointerEnter={() => setActive(c.key)}
                                    onPointerLeave={() => setActive(null)}
                                    onFocus={() => setActive(c.key)}
                                    onBlur={() => setActive(null)}
                                >
                                    <div className="chart__stack">
                                        {/* Drawn bottom up, in series order */}
                                        {[...series].reverse().map((s) => {
                                            const v = c.values[s.key] ?? 0;
                                            return v > 0 ? (
                                                <span key={s.key} className="chart__part" style={{ height: `${(v / top) * 100}%`, background: s.color }} />
                                            ) : null;
                                        })}
                                    </div>
                                    <span className="chart__x" aria-hidden="true">
                                        {c.label}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </>
            )}
        </figure>
    );
}

export interface BarRow {
    key: string;
    label: string;
    value: number;
    /** Written after the value, e.g. "12 trips". */
    note?: string;
}

/** A ranked list with a bar for scale and the value written out, one colour. */
export function BarList({ rows, format = formatCents, color = 'var(--chart-1)' }: { rows: BarRow[]; format?: (v: number) => string; color?: string }) {
    const most = Math.max(...rows.map((r) => r.value), 1);
    return (
        <ul className="list-reset bar-list">
            {rows.map((r) => (
                <li key={r.key} className="bar-list__row">
                    <span className="bar-list__label">{r.label}</span>
                    <span className="bar-list__track" aria-hidden="true">
                        {/* A week with nothing in it draws no bar: 1% of a track is a
                            visible tick beside a written 0, which reads as a value */}
                        <span
                            className="bar-list__bar"
                            style={{
                                width: r.value > 0 ? `${Math.max(1, (r.value / most) * 100)}%` : 0,
                                background: color,
                            }}
                        />
                    </span>
                    <span className="bar-list__value">
                        {format(r.value)}
                        {r.note && <span className="muted"> · {r.note}</span>}
                    </span>
                </li>
            ))}
        </ul>
    );
}
