import { Link } from 'react-router-dom';
import { Button, Caps } from '../../components/ui';
import { cn } from '../../lib/cn';
import type { Suggestion } from './suggestMath';

interface Props {
    householdId: string;
    suggestions: Suggestion[];
    /** Plan a book recipe (the meal plan and overview); without it, book recipes just link. */
    onPlan?: (s: Suggestion) => void;
    /** The suggestion being planned, to show its button busy. */
    busyKey?: string | null;
    /** Carried to the recipe page, so it opens for the same people. */
    eating?: string | null;
    /** What can I make?: says what's missing and offers to add it to the shopping list. */
    onShop?: (s: Suggestion) => void;
}

/** Where a library recipe is reviewed and saved before it can be planned. */
function libraryReviewLink(householdId: string, id: string): string {
    return `/h/${householdId}/kitchen/find?library=${encodeURIComponent(id)}`;
}

/**
 * Suggested recipes with why each is suggested: cost a serving, what it uses
 * from the pantry or garden, sales and nutrition. Library recipes open for
 * review and saving; book recipes open, or are planned straight away.
 */
export function SuggestionList({ householdId, suggestions, onPlan, busyKey, eating, onShop }: Props) {
    const showsLibrary = suggestions.some((s) => s.candidate.source === 'library');
    return (
        <>
        <ul className="list-reset suggestions">
            {suggestions.map((s) => {
                const c = s.candidate;
                const href = c.source === 'book' ? `/h/${householdId}/kitchen/${c.id}${eating ? `?eating=${eating}` : ''}` : libraryReviewLink(householdId, c.id);
                return (
                    <li key={c.key} className="suggestion">
                        {c.photoUrl ? (
                            <img className="suggestion__photo" src={c.photoUrl} alt="" loading="lazy" />
                        ) : (
                            <span className="suggestion__photo suggestion__photo--empty" aria-hidden="true" />
                        )}
                        <span className="suggestion__text">
                            <Link to={href} className="suggestion__title link">
                                {c.title}
                            </Link>
                            {c.source === 'library' && (
                                <Caps as="span" className="pill suggestion__source">
                                    Recipe library
                                </Caps>
                            )}
                            {onShop && s.missing.length > 0 && (
                                <span className="suggestion__missing">Missing {s.missing.map((m) => m.toLowerCase()).join(', ')}</span>
                            )}
                            <span className={cn('suggestion__reasons', 'muted')}>{s.reasons.slice(0, 4).join(' · ') || 'Suits everyone eating'}</span>
                        </span>
                        <span className="suggestion__action">
                            {c.source === 'book' && onShop && s.missing.length > 0 ? (
                                <Button size="sm" variant="secondary" loading={busyKey === c.key} disabled={Boolean(busyKey)} onClick={() => onShop(s)}>
                                    Add {s.missing.length} to the list
                                </Button>
                            ) : c.source === 'book' && onPlan ? (
                                <Button size="sm" variant="secondary" loading={busyKey === c.key} disabled={Boolean(busyKey)} onClick={() => onPlan(s)}>
                                    Plan it
                                </Button>
                            ) : c.source === 'library' ? (
                                <Link to={href} className="btn btn--ghost btn--sm">
                                    Review and save
                                </Link>
                            ) : null}
                        </span>
                    </li>
                );
            })}
        </ul>
        {showsLibrary && (
            <p className="muted find-credit">
                Recipe library data from{' '}
                <a className="link" href="https://www.themealdb.com" target="_blank" rel="noopener noreferrer">
                    TheMealDB
                </a>
                .
            </p>
        )}
        </>
    );
}
