import { Link } from 'react-router-dom';
import { Row, RowList } from '../../components/ui';
import { TodayMealsTile } from '../meals/TodayMealsTile';
import { useRecipeBooks } from './booksApi';
import { PantryQuickLink } from './PantryQuickLink';
import { useRecipeRows } from './useRecipeRows';
import { RECIPE_LIBRARY_ENABLED } from './mealDbApi';

/** "1 recipe", "3 recipes" */
function counted(n: number, one: string, many: string): string {
    return `${n} ${n === 1 ? one : many}`;
}

/**
 * The Kitchen tab's overview (owner, Dec 4, 2026): the kitchen's contents as a
 * ledger index. Today's meals come first, then the recipe book, the ways to
 * find a recipe and the pantry, each on its own rule (Dec 6, 2026, The Estate
 * Ledger) rather than three identical raised cards.
 */
export function KitchenOverview({ householdId }: { householdId: string }) {
    const { recipes, loading, error } = useRecipeRows(householdId);
    const { books } = useRecipeBooks(householdId);
    const house = recipes.filter((recipe) => recipe.status === 'house').length;

    let bookLine: string;
    if (error) {
        bookLine = "The recipe book couldn't be loaded.";
    } else if (loading) {
        bookLine = 'Counting the recipes…';
    } else if (recipes.length === 0) {
        bookLine = 'The pages are blank. Add your first recipe.';
    } else {
        bookLine = [counted(house, 'house recipe', 'house recipes'), counted(recipes.length - house, 'to try', 'to try')].join(' · ');
        if (books.length > 0) bookLine += ` · ${counted(books.length, 'book', 'books')}`;
    }

    return (
        /* A section of the Kitchen page, which already carries the h1 */
        <div className="kitchen-overview">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="kitchen-overview-title">
                        Overview
                    </h2>
                    <p className="muted">
                        What's cooking today, what's in the pantry, and the whole recipe book.
                    </p>
                </div>
            </div>
            <section className="section" aria-labelledby="kitchen-today">
                <div className="section-head section-head--sub">
                    <h3 className="section-head__title" id="kitchen-today">
                        Suggested meals
                    </h3>
                    <Link to={`/h/${householdId}/kitchen?tab=meals`} className="link">
                        Plan the week
                    </Link>
                </div>
                <TodayMealsTile householdId={householdId} />
            </section>

            <section className="section" aria-labelledby="kitchen-book">
                <div className="section-head section-head--sub">
                    <h3 className="section-head__title" id="kitchen-book">
                        The recipe book
                    </h3>
                    {!loading && !error && (
                        <span className="section-head__figure">{counted(recipes.length, 'recipe', 'recipes')}</span>
                    )}
                </div>
                <p className="section__note">{bookLine}</p>
                <RowList label="The recipe book">
                    <Row
                        title={
                            <Link to={`/h/${householdId}/kitchen?tab=book`} className="link">
                                Open the recipe book
                            </Link>
                        }
                        meta="Contents by course, every plate, and your own books"
                    />
                </RowList>
            </section>

            <section className="section" aria-labelledby="kitchen-find">
                <div className="section-head section-head--sub">
                    <h3 className="section-head__title" id="kitchen-find">
                        Find a recipe
                    </h3>
                </div>
                <RowList label="Find a recipe">
                    <Row
                        title={
                            <Link to={`/h/${householdId}/kitchen/find?tab=web`} className="link">
                                Search the web
                            </Link>
                        }
                        meta="A link, or the Save to Veldrune bookmarklet, reviewed before it's saved"
                    />
                    {RECIPE_LIBRARY_ENABLED && (
                        <Row
                            title={
                                <Link to={`/h/${householdId}/kitchen/find`} className="link">
                                    Recipe library
                                </Link>
                            }
                            meta="Free recipes from TheMealDB, opened for review"
                        />
                    )}
                    <Row
                        title={
                            <Link to={`/h/${householdId}/kitchen/now`} className="link">
                                What can I make?
                            </Link>
                        }
                        meta="Recipes the pantry nearly covers"
                    />
                </RowList>
            </section>

            <section className="section" aria-labelledby="kitchen-pantry">
                <div className="section-head section-head--sub">
                    <h3 className="section-head__title" id="kitchen-pantry">
                        Pantry
                    </h3>
                </div>
                <RowList label="Pantry">
                    <PantryQuickLink householdId={householdId} />
                </RowList>
            </section>
        </div>
    );
}
