import { useEffect, useRef, type ReactNode } from 'react';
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
    /**
     * Below 600px each row becomes a card: its heading cell on a line of its own,
     * then every figure with its column's name in front of it. Cells that need a
     * name carry `data-label`. A table that fits leaves this off and keeps its
     * columns as they are.
     */
    stack?: boolean;
    children: ReactNode;
}

/**
 * Below 600px a stacked table's parts are `display: block`, and some browsers then
 * drop the table's structure: the rows stop being rows, and a cell's column is
 * never read with its figure. Roles that say the same thing the markup already
 * means cost nothing above 600px and keep the table whole below it. They are set
 * on the DOM rather than passed down because the rows and cells are written by the
 * caller, fragments and all.
 */
function markStackedRoles(table: HTMLTableElement | null) {
    if (!table) return;
    const mark = (el: Element | null, role: string) => {
        if (el && !el.hasAttribute('role')) el.setAttribute('role', role);
    };
    mark(table, 'table');
    for (const group of Array.from(table.children)) {
        if (group.tagName === 'CAPTION') continue;
        mark(group, 'rowgroup');
        for (const row of Array.from(group.children)) {
            mark(row, 'row');
            for (const cell of Array.from(row.children)) {
                if (cell.tagName === 'TH') mark(cell, cell.getAttribute('scope') === 'row' ? 'rowheader' : 'columnheader');
                else mark(cell, 'cell');
            }
        }
    }
}

/**
 * A real table for figures (Dec 6, 2026). The app had seven tables and dozens of
 * rows pretending to be tables, so nothing lined up. Cells are written by the
 * caller, which keeps each one readable; give a numeric column `ledger__num`
 * and it lines up on the right, in tabular figures.
 */
export function Ledger({ id, columns, caption, className, stack, children }: LedgerProps) {
    const wrap = useRef<HTMLDivElement>(null);

    // A table that scrolls inside its box has to be reachable by keyboard, or the
    // columns past the edge can't be read. One that fits, and every stacked table
    // on a phone, stays out of the Tab order and isn't announced as a region.
    useEffect(() => {
        const el = wrap.current;
        if (!el) return;
        const table = el.querySelector('table');
        const measure = () => {
            const scrolls = el.scrollWidth > el.clientWidth + 1;
            el.tabIndex = scrolls ? 0 : -1;
            if (!scrolls) {
                el.removeAttribute('role');
                el.removeAttribute('aria-label');
                el.removeAttribute('tabindex');
                return;
            }
            el.setAttribute('role', 'region');
            el.setAttribute('aria-label', caption ?? 'Table');
        };
        if (stack) markStackedRoles(table);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        if (table) observer.observe(table);
        return () => observer.disconnect();
    }, [children, stack, caption]);

    return (
        <div ref={wrap} className="ledger-wrap">
            <table id={id} className={cn('ledger', stack && 'ledger--stack', className)}>
                {caption && <caption>{caption}</caption>}
                <thead>
                    <tr>
                        {columns.map((column) => (
                            // The head is set in small caps by the stylesheet, and Chromium puts
                            // that case into the accessible name, so a screen reader would hear
                            // "CALORIES" and some read it letter by letter. The label says it
                            // in the words it was written in, whatever the capitals look like.
                            <th
                                key={column.key}
                                scope="col"
                                aria-label={column.label}
                                className={column.numeric ? 'ledger__num' : undefined}
                            >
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
