/**
 * A page-shaped loading state.
 *
 * A bare spinner leaves the page empty and then snaps the whole layout in. These
 * rows reserve the shape the content will take, so nothing jumps when it
 * arrives. They are decoration only: the screen reader hears the one label.
 *
 * The shimmer is opacity alone, and reduced motion leaves the rows still.
 */
export function SkeletonRows({ rows = 5, label = 'Loading' }: { rows?: number; label?: string }) {
    return (
        <div className="skeleton" role="status" aria-live="polite">
            <span className="skeleton__label">{label}</span>
            <span className="skeleton__rows" aria-hidden="true">
                {Array.from({ length: rows }, (_, index) => (
                    <span key={index} className="skeleton__row" style={{ width: `${92 - (index % 3) * 9}%` }} />
                ))}
            </span>
        </div>
    );
}
