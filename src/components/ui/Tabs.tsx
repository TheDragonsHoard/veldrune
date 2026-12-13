import * as RadixTabs from '@radix-ui/react-tabs';
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

export interface TabItem<K extends string> {
    key: K;
    label: ReactNode;
}

interface TabsProps<K extends string> {
    /** Names the tab bar for screen readers, e.g. "Chore sections". */
    label: string;
    items: TabItem<K>[];
    value: K;
    onChange: (key: K) => void;
    /** 'pill' is the app's standard bar; 'book' is the outlined toggle used in the recipe book. */
    variant?: 'pill' | 'book';
    /** Shown at the end of the tab bar, such as a "New conversation" button. */
    actions?: ReactNode;
    /** Space between the tab bar and the panel, matching Stack. */
    gap?: 'sm' | 'md' | 'lg' | 'xl';
    /** The open tab's content. */
    children: ReactNode;
}

/**
 * A tab bar and the open tab's panel, on Radix Tabs: arrow keys move between tabs,
 * and the panel is labelled by its tab. The open tab is controlled, so pages keep it
 * in the address (?tab=) and refreshing stays on the same view.
 */
export function Tabs<K extends string>({
    label,
    items,
    value,
    onChange,
    variant = 'pill',
    actions,
    gap = 'lg',
    children,
}: TabsProps<K>) {
    const listRef = useRef<HTMLDivElement>(null);

    // On phones a long bar scrolls sideways. Bring the open tab into the bar, so
    // a link straight to ?tab=emergency doesn't open with its tab off the edge.
    useEffect(() => {
        const open = listRef.current?.querySelector<HTMLElement>('[data-state="active"]');
        open?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [value]);

    // Mark which edges have more tabs, so the fade in responsive.css only shows
    // where the bar really continues (and at the left once it is scrolled).
    useEffect(() => {
        const bar = listRef.current;
        if (!bar) return;
        const update = () => {
            bar.dataset.moreStart = String(bar.scrollLeft > 2);
            bar.dataset.moreEnd = String(bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 2);
        };
        update();
        bar.addEventListener('scroll', update, { passive: true });
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
        observer?.observe(bar);
        return () => {
            bar.removeEventListener('scroll', update);
            observer?.disconnect();
        };
    }, [items.length]);

    const list = (
        <RadixTabs.List ref={listRef} className={variant === 'book' ? 'find-tabs' : 'tabs'} aria-label={label}>
            {items.map((item) => (
                <RadixTabs.Trigger
                    key={item.key}
                    value={item.key}
                    className={variant === 'book' ? 'book-toggle' : 'tabs__tab'}
                    // The bar is set in capitals by the stylesheet and Chromium puts that
                    // case into the tab's name, so the label as written is what is read.
                    aria-label={typeof item.label === 'string' ? item.label : undefined}
                >
                    {item.label}
                </RadixTabs.Trigger>
            ))}
        </RadixTabs.List>
    );

    return (
        <RadixTabs.Root
            className={cn('stack', `stack--${gap}`)}
            value={value}
            onValueChange={(next) => onChange(next as K)}
        >
            {actions ? (
                <div className="tabs-bar">
                    {list}
                    {actions}
                </div>
            ) : (
                list
            )}
            {/* Only the open tab's panel is rendered, so one panel follows the value */}
            <RadixTabs.Content value={value} className="stack stack--lg tabs-panel">
                {children}
            </RadixTabs.Content>
        </RadixTabs.Root>
    );
}
