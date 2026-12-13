import { SearchIcon } from '../../../components/icons';
import { Input, Select } from '../../../components/ui';
import type { AdPlace } from './adPlaces';

interface SortOption {
    key: string;
    label: string;
}

interface Props {
    /** The search box's own label, since the two tabs search different things. */
    label: string;
    query: string;
    onQuery: (query: string) => void;
    placeholder?: string;
    /** Left off where a sort has no meaning, as on the Deals tab's grouped list. */
    sort?: { value: string; options: SortOption[]; onChange: (key: string) => void };
    /** The followed stores with sales here, to narrow the list to one of them. */
    places?: { items: AdPlace[]; selected: string | null; onSelect: (id: string | null) => void; total: number; label?: string };
}

/**
 * The search above a list of sales, and the sort where one applies.
 *
 * Both the Deals and Weekly ad tabs search with this, under the same `adq`
 * parameter, so one search bar reads the same on either tab and the flyer
 * sales narrow with the rest. The words are kept exactly as typed (a trailing
 * space included), so more than one word can be entered; the matching trims.
 */
export function AdFilterBar({ label, query, onQuery, placeholder = 'Search', sort, places }: Props) {
    // One store is no choice at all; the chosen one stays, so it can be switched off
    const showPlaces = places !== undefined && (places.items.length > 1 || places.selected !== null);

    return (
        <>
        <div className="ad-filters">
            <label className="ad-search">
                <SearchIcon />
                <Input
                    type="search"
                    aria-label={label}
                    placeholder={placeholder}
                    value={query}
                    onChange={(e) => onQuery(e.target.value)}
                />
            </label>
            {sort && (
                <label className="ad-sort">
                    <span className="muted">Sort</span>
                    <Select value={sort.value} onChange={(e) => sort.onChange(e.target.value)}>
                        {sort.options.map((option) => (
                            <option key={option.key} value={option.key}>
                                {option.label}
                            </option>
                        ))}
                    </Select>
                </label>
            )}
        </div>
        {showPlaces && places && (
            <div className="ad-departments" role="group" aria-label={places.label ?? 'Store'}>
                <button
                    type="button"
                    className="ad-chip"
                    aria-pressed={!places.selected}
                    // Drawn in capitals, so the button says its words as written
                    aria-label={`All stores ${places.total}`}
                    onClick={() => places.onSelect(null)}
                >
                    All stores {places.total}
                </button>
                {places.items.map((place) => (
                    <button
                        key={place.id}
                        type="button"
                        className="ad-chip"
                        aria-pressed={places.selected === place.id}
                        aria-label={`${place.label} ${place.count}`}
                        onClick={() => places.onSelect(places.selected === place.id ? null : place.id)}
                    >
                        {place.label} {place.count}
                    </button>
                ))}
            </div>
        )}
        </>
    );
}
