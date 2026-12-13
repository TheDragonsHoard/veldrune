import { Input, Select } from '../../../components/ui';
import { cn } from '../../../lib/cn';
import type { MemberProfile } from '../../health/healthApi';
import type { useEating } from '../../health/useEating';
import { CUISINES, CUISINE_LABELS, DIETS, DIET_LABELS, TIME_FILTERS, type Diet } from '../categories';
import { FIT_FILTERS, NUTRITION_FILTERS, SORTS, STATUS_TABS, type FitFilter, type SortKey, type StatusFilter } from './bookOptions';

interface Props {
    query: string;
    cuisine: string;
    timeKey: string;
    nutritionKey: string;
    sort: SortKey;
    status: StatusFilter;
    diets: Diet[];
    /** Whether anyone has diets or health needs, which adds Cooking for and Show. */
    anyNeeds: boolean;
    profiles: MemberProfile[];
    who: ReturnType<typeof useEating>;
    fitFilter: FitFilter;
    shown: number;
    total: number;
    filtersOn: boolean;
    /** Changes address params; an empty value or 'all' removes one. */
    onUpdate: (patch: Record<string, string>) => void;
    onToggleDiet: (diet: Diet) => void;
    onClear: () => void;
}

/** The recipe book's search, filters, order and dietary chips. */
export function BookFilters(props: Props) {
    const { who, onUpdate } = props;
    return (
        <section className="book-filters" aria-label="Find a recipe">
            <div className="book-filters__search">
                <label className="sr-only" htmlFor="bookSearch">
                    Search the book
                </label>
                <Input id="bookSearch" type="search" placeholder="Search by dish, ingredient, cuisine…" value={props.query} onChange={(e) => onUpdate({ q: e.target.value })} />
            </div>

            <div className="book-filters__row">
                <label className="book-filters__select">
                    <span>Cuisine</span>
                    <Select className="input--compact" value={props.cuisine} aria-label="Cuisine" onChange={(e) => onUpdate({ cuisine: e.target.value })}>
                        <option value="">Any cuisine</option>
                        {CUISINES.map((c) => (
                            <option key={c} value={c}>
                                {CUISINE_LABELS[c]}
                            </option>
                        ))}
                    </Select>
                </label>

                <label className="book-filters__select">
                    <span>Time</span>
                    <Select className="input--compact" value={props.timeKey} aria-label="Time" onChange={(e) => onUpdate({ time: e.target.value })}>
                        <option value="">Any time</option>
                        {TIME_FILTERS.map((t) => (
                            <option key={t.key} value={t.key}>
                                {t.label}
                            </option>
                        ))}
                    </Select>
                </label>

                <label className="book-filters__select">
                    <span>Nutrition</span>
                    <Select className="input--compact" value={props.nutritionKey} aria-label="Nutrition" onChange={(e) => onUpdate({ nutrition: e.target.value })}>
                        <option value="">Any, per serving</option>
                        {NUTRITION_FILTERS.map((f) => (
                            <option key={f.key} value={f.key}>
                                {f.label}
                            </option>
                        ))}
                    </Select>
                </label>

                <label className="book-filters__select">
                    <span>Order</span>
                    <Select className="input--compact" value={props.sort} aria-label="Order" onChange={(e) => onUpdate({ sort: e.target.value })}>
                        {SORTS.map((s) => (
                            <option key={s.key} value={s.key}>
                                {s.label}
                            </option>
                        ))}
                    </Select>
                </label>

                {props.anyNeeds && (
                    <>
                        <label className="book-filters__select">
                            <span>Cooking for</span>
                            <Select
                                value={who.raw === null ? '' : who.eating.length === 1 ? who.eating[0].personId : 'some'}
                                aria-label="Cooking for"
                                onChange={(e) => who.setIds(e.target.value ? [e.target.value] : null)}
                            >
                                <option value="">Everyone</option>
                                {props.profiles.map((p) => (
                                    <option key={p.personId} value={p.personId}>
                                        {p.isSelf ? 'Just me' : p.name}
                                    </option>
                                ))}
                                {who.raw !== null && who.eating.length !== 1 && (
                                    <option value="some" disabled>
                                        {who.eating.length} people
                                    </option>
                                )}
                            </Select>
                        </label>
                        <label className="book-filters__select">
                            <span>Show</span>
                            <Select className="input--compact" value={props.fitFilter} aria-label="Show" onChange={(e) => onUpdate({ fits: e.target.value })}>
                                {FIT_FILTERS.map((f) => (
                                    <option key={f.key} value={f.key}>
                                        {f.label}
                                    </option>
                                ))}
                            </Select>
                        </label>
                    </>
                )}

                <div className="book-filters__status" role="group" aria-label="Recipe type">
                    {STATUS_TABS.map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            aria-pressed={props.status === tab.key}
                            className={cn('book-toggle', props.status === tab.key && 'book-toggle--on')}
                            onClick={() => onUpdate({ status: tab.key })}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="book-filters__diets" role="group" aria-label="Dietary">
                {DIETS.map((diet) => {
                    const on = props.diets.includes(diet);
                    return (
                        <button key={diet} type="button" aria-pressed={on} className={cn('diet-chip', on && 'diet-chip--on')} onClick={() => props.onToggleDiet(diet)}>
                            {DIET_LABELS[diet]}
                        </button>
                    );
                })}

                <span className="book-filters__result" aria-live="polite">
                    {props.shown} of {props.total}
                    {props.filtersOn && (
                        <button type="button" className="book-filters__clear" onClick={props.onClear}>
                            Clear all
                        </button>
                    )}
                </span>
            </div>
        </section>
    );
}
