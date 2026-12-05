import { Link } from 'react-router-dom';
import { Card } from '../../components/ui';
import { TodayMealsTile } from '../meals/TodayMealsTile';
import { useRecipeBooks } from './booksApi';
import { PantryQuickLink } from './PantryQuickLink';
import { useRecipeRows } from './useRecipeRows';

/** "1 recipe", "3 recipes" */
function counted(n: number, one: string, many: string): string {
    return `${n} ${n === 1 ? one : many}`;
}

/**
 * The Kitchen tab's overview (owner, Dec 4, 2026): the three parts of the
 * kitchen at a glance, each a card that opens its section. Suggested meals
 * shows today's plan and dinner ideas, the recipe book its counts, and the
 * pantry what's stocked and low.
 */
export function KitchenOverview({
    householdId,
    householdName,
}: {
    householdId: string;
    householdName: string;
}) {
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
        const parts = [
            counted(recipes.length, 'recipe', 'recipes'),
            `${house} house`,
            `${recipes.length - house} to try`,
        ];
        if (books.length > 0) parts.push(counted(books.length, 'book', 'books'));
        bookLine = parts.join(' · ');
    }

    return (
        <section className="kitchen-overview" aria-labelledby="kitchen-overview-title">
            <header className="kitchen-overview__head">
                <p className="eyebrow">Kitchen</p>
                <h2 id="kitchen-overview-title">The {householdName} kitchen</h2>
                <p className="muted">
                    What's cooking today, what's in the pantry, and the whole recipe book.
                </p>
            </header>

            <div className="kitchen-overview__grid">
                <div className="kitchen-overview__main">
                    <TodayMealsTile householdId={householdId} />
                </div>

                <div className="kitchen-overview__side">
                    <Card elevated>
                        <p className="eyebrow">Recipes</p>
                        <h3>Recipe book</h3>
                        <p className="muted">{bookLine}</p>
                        <Link to={`/h/${householdId}/kitchen?tab=book`} className="link">
                            Open the recipe book
                        </Link>
                    </Card>

                    <Card elevated>
                        <p className="eyebrow">Find more</p>
                        <h3>Find a recipe</h3>
                        <p className="muted">
                            Search the web for a recipe and save it to one of your books, browse the
                            free recipe library, or see what the pantry can make.
                        </p>
                        <div className="kitchen-overview__links">
                            <Link to={`/h/${householdId}/kitchen/find?tab=web`} className="link">
                                Search the web
                            </Link>
                            <Link to={`/h/${householdId}/kitchen/find`} className="link">
                                Recipe library
                            </Link>
                            <Link to={`/h/${householdId}/kitchen/now`} className="link">
                                What can I make?
                            </Link>
                        </div>
                    </Card>

                    <PantryQuickLink householdId={householdId} />
                </div>
            </div>
        </section>
    );
}
