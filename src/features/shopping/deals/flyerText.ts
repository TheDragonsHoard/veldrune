import type { Flyer } from './flippApi';

const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

/** A flyer's run: "Mar 3 – Mar 9", "Until Mar 9", "From Mar 3", or nothing without dates. */
export function flyerDates(flyer: Pick<Flyer, 'validFrom' | 'validTo'>): string | null {
    const from = flyer.validFrom ? dayFormat.format(new Date(flyer.validFrom)) : null;
    const to = flyer.validTo ? dayFormat.format(new Date(flyer.validTo)) : null;
    if (from && to) return `${from} – ${to}`;
    return to ? `Until ${to}` : from ? `From ${from}` : null;
}
