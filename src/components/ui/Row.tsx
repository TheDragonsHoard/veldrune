import type { ReactNode, Ref } from 'react';
import { cn } from '../../lib/cn';

interface RowProps {
    /** The row element itself, for the long-list reveal (lib/listReveal.ts). */
    ref?: Ref<HTMLLIElement>;
    /** A control before the text: a tick box, an icon. */
    leading?: ReactNode;
    /** The row's main text. */
    title: ReactNode;
    /** A line under it: when, how often, whose, or what it uses. */
    meta?: ReactNode;
    /** A short figure at the right: a price, a count, a date. */
    figure?: ReactNode;
    /** Buttons at the end of the row. */
    actions?: ReactNode;
    /** A done row is muted, never faded: opacity cannot hold AA. */
    done?: boolean;
    className?: string;
}

/**
 * One ruled row in a list (Dec 6, 2026). Same height and rhythm everywhere, so
 * chores, shopping, pantry, meds, pet routines and journal entries line up
 * across pages, and figures sit in a column instead of floating in a card.
 * Put rows inside RowList, and separate facts with a middot, not a second card.
 */
export function Row({ ref, leading, title, meta, figure, actions, done = false, className }: RowProps) {
    return (
        <li ref={ref} className={cn('ledger-row', done && 'ledger-row--done', className)}>
            {leading && <span className="ledger-row__leading">{leading}</span>}
            <span className="ledger-row__body">
                <span className="ledger-row__title">{title}</span>
                {meta && <span className="ledger-row__meta">{meta}</span>}
            </span>
            {figure !== undefined && <span className="ledger-row__figure">{figure}</span>}
            {actions && <span className="ledger-row__actions">{actions}</span>}
        </li>
    );
}

interface RowListProps {
    /** Names the list for screen readers when the heading is not enough. */
    label?: string;
    className?: string;
    children: ReactNode;
}

/** The list a Row belongs to. */
export function RowList({ label, className, children }: RowListProps) {
    return (
        <ul aria-label={label} className={cn('list-reset ledger-list', className)}>
            {children}
        </ul>
    );
}
