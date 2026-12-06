/**
 * Long-list rows rise in as they reach the screen. This is deliberately
 * independent of motion's LazyMotion features, which arrive after the first
 * page: a row mounted before they load would otherwise never move. Only a row
 * waiting below the fold is moved down, so nothing already on screen jumps.
 * The look is .row-reveal in components.css.
 */
const REVEAL_MARGIN = 40;

/** Whether a row starting at `top` should wait below the fold. */
export function waitsBelowFold(top: number, viewHeight: number): boolean {
    return top > viewHeight - REVEAL_MARGIN;
}

let observer: IntersectionObserver | null = null;

/** Rows still waiting below the fold, so removed ones can be let go. */
const waiting = new Set<Element>();

function revealObserver(): IntersectionObserver {
    observer ??= new IntersectionObserver(
        (entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                entry.target.classList.add('row-reveal--in');
                observer?.unobserve(entry.target);
                waiting.delete(entry.target);
            }
            for (const node of waiting) {
                if (node.isConnected) continue;
                observer?.unobserve(node);
                waiting.delete(node);
            }
        },
        { rootMargin: `0px 0px -${REVEAL_MARGIN}px 0px` },
    );
    return observer;
}

/** Rows mounting together, measured in one pass rather than one layout each. */
let queued: HTMLElement[] = [];
let flushScheduled = false;

function flush(): void {
    flushScheduled = false;
    const nodes = queued.filter((node) => node.isConnected);
    queued = [];
    if (nodes.length === 0) return;

    // Read every position first, then write: one layout for the whole list
    const below = nodes.filter((node) => waitsBelowFold(node.getBoundingClientRect().top, window.innerHeight));
    if (below.length === 0) return;

    const observer = revealObserver();
    for (const node of below) {
        node.classList.add('row-reveal');
        waiting.add(node);
        observer.observe(node);
    }
}

/** A ref callback: hand the same one to every row in a list. */
export function revealRow(node: HTMLElement | null): void {
    if (!node || !('IntersectionObserver' in window)) return;
    queued.push(node);
    if (flushScheduled) return;
    flushScheduled = true;
    queueMicrotask(flush);
}
