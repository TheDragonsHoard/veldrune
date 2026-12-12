import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface LedgerColumn {
    /** A stable key, used for the React key of the heading cell. */
    key: string;
    label: string;
    /** Right-aligned, for money, counts and sizes. */
    numeric?: boolean;
}

interface LedgerProps {
    /** For aria-controls of a button that shows or hides the table. */
    id?: string;
    columns: LedgerColumn[];
    /** Says what the table is, for screen readers and print. */
    caption?: string;
    className?: string;
    children: ReactNode;
}

/**
 * A real table for figures (Dec 6, 2026). The app had seven tables and dozens of
 * rows pretending to be tables, so nothing lined up. Cells are written by the
 * caller, which keeps each one readable; give a numeric column `ledger__num`
 * and it lines up on the right, in tabular figures.
 */
export function Ledger({ id, columns, caption, className, children }: LedgerProps) {
    // A wide table scrolls inside this box, and a box that scrolls has to be
    // reachable by keyboard, or the columns past the edge can't be read.
    return (
        <div className="ledger-wrap" tabIndex={0} role="region" aria-label={caption ?? 'Table'}>
            {caption && <span className="sr-only">{caption}</span>}
            <table id={id} className={cn('ledger', className)}>
                {caption && <caption>{caption}</caption>}
                <thead>
                    <tr>
                        {columns.map((column) => (
                            <th key={column.key} scope="col" className={column.numeric ? 'ledger__num' : undefined}>
                                {column.label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>{children}</tbody>
            </table>
        </div>
    );
}
