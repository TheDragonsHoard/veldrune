import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Caps } from './Caps';

export type PageFrame = 'read' | 'work' | 'wide';

interface PageProps {
    /** The small line above the title, naming the section: "Shopping", "Health". */
    eyebrow?: string;
    /** A crop or a species writes its scientific name in italics. */
    title: ReactNode;
    /** One line saying what the page is for. Never a paragraph. */
    purpose?: ReactNode;
    /** The page's primary buttons, at the right of the title. */
    actions?: ReactNode;
    /**
     * How wide the content sits: read for prose and long forms, work (the
     * default) for lists and cards, wide for charts and tables.
     */
    frame?: PageFrame;
    className?: string;
    children: ReactNode;
}

/**
 * Every page's frame (Dec 6, 2026): one title block with a rule under it, one
 * measure for the content, one rhythm. Pages used to build this by hand, which
 * is how 46 page headings drifted apart.
 */
export function Page({
    eyebrow,
    title,
    purpose,
    actions,
    frame = 'work',
    className,
    children,
}: PageProps) {
    return (
        <div className={cn('page', `page--${frame}`, className)}>
            <header className="page-head">
                <div className="page-head__text">
                    {eyebrow && <Caps className="eyebrow">{eyebrow}</Caps>}
                    {/* Every page owns its h1; the shell never supplies it */}
                    <h1 className="page-head__title">{title}</h1>
                    {purpose && <p className="page-head__purpose">{purpose}</p>}
                </div>
                {actions && <div className="page-head__actions">{actions}</div>}
            </header>
            <div className="page__body">{children}</div>
        </div>
    );
}
