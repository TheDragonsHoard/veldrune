import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui';

/**
 * The overview's Kitchen bar (owner, Dec 4, 2026): a quick way into the recipe
 * book, the planned meals and the pantry, and a recipe lookup that opens the
 * book on its results (?q= is the book's own search).
 */
export function KitchenBar({ householdId }: { householdId: string }) {
    const navigate = useNavigate();
    const [query, setQuery] = useState('');

    function search(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const q = query.trim();
        navigate(`/h/${householdId}/kitchen${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    }

    return (
        <div className="kitchen-bar">
            <nav className="kitchen-bar__links" aria-label="Kitchen">
                <Link to={`/h/${householdId}/kitchen`}>Recipe book</Link>
                <Link to={`/h/${householdId}/kitchen?tab=meals`}>Suggested meals</Link>
                <Link to={`/h/${householdId}/kitchen?tab=pantry`}>Pantry</Link>
            </nav>
            <form className="kitchen-bar__search" role="search" onSubmit={search}>
                <label className="sr-only" htmlFor="overviewRecipeSearch">
                    Look up a recipe
                </label>
                <input
                    id="overviewRecipeSearch"
                    className="input input--compact"
                    type="search"
                    placeholder="Look up a recipe…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
                <Button type="submit" variant="secondary" size="sm">
                    Search
                </Button>
            </form>
        </div>
    );
}
