import type { ElementType, ReactNode } from 'react';

interface CapsProps {
    /** The words as they are written; the stylesheet draws them in capitals. */
    children: ReactNode;
    /** What to draw it as: a paragraph for a label, a heading for a section. */
    as?: ElementType;
    className?: string;
}

/**
 * A label the stylesheet sets in capitals ("Shopping", "Today", "Knead", "Debug").
 * Chromium puts that case into the accessible name, so a screen reader hears
 * "SHOPPING" and spells a short one out letter by letter. The visible copy is
 * therefore hidden from assistive technology and the words as written are read
 * instead; the look is the stylesheet's and doesn't change.
 *
 * Don't use this for an element another element points at (aria-labelledby reads
 * its text, which would then double), or for anything whose children are not text.
 */
export function Caps({ children, as: Tag = 'p', className }: CapsProps) {
    return (
        <Tag className={className}>
            <span className="sr-only">{children}</span>
            <span aria-hidden="true">{children}</span>
        </Tag>
    );
}
