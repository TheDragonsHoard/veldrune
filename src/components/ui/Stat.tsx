import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Caps } from './Caps';

interface StatProps {
    /** What the figure is: "This month", "To buy". */
    label: string;
    value: ReactNode;
    /** A quiet line under it: "3 stores", "after coupons". */
    hint?: ReactNode;
    className?: string;
}

/**
 * One figure with its label (Dec 6, 2026). A row of these replaces the grid of
 * identical metric cards: the label is small caps in the index colour, the
 * figure is the largest type on the page, and the numbers are tabular so two
 * strips in a row keep their columns.
 */
export function Stat({ label, value, hint, className }: StatProps) {
    return (
        <div className={cn('stat', className)}>
            <Caps className="stat__label">{label}</Caps>
            <p className="stat__value">{value}</p>
            {hint && <p className="stat__hint">{hint}</p>}
        </div>
    );
}

/** The row a Stat belongs to, ruled top and bottom. */
export function StatStrip({ className, children }: { className?: string; children: ReactNode }) {
    return <div className={cn('stat-strip', className)}>{children}</div>;
}
