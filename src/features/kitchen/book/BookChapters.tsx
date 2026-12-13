import { Caps } from '../../../components/ui';
import { cn } from '../../../lib/cn';
import { revealRow } from '../../../lib/listReveal';
import type { RecipeFit } from '../../health/tailor';
import type { Nutrition } from '../../nutrition/nutritionMath';
import type { Recipe } from '../kitchenApi';
import { RecipeCard } from '../RecipeCard';
import type { RecipesData } from '../useRecipes';

export interface Chapter {
    key: string;
    numeral: string;
    label: string;
    items: Recipe[];
}

interface Props {
    householdId: string;
    chapters: Chapter[];
    /** The chapter picked in the contents (?course=), or 'all'. */
    course: string;
    countsByCourse: Map<string, number>;
    /** Recipes matching the filters, across every chapter. */
    filteredCount: number;
    shownCount: number;
    onCourse: (course: string) => void;
    onClear: () => void;
    data: RecipesData;
    fits: Map<string, RecipeFit>;
    perServing: Map<string, Nutrition>;
    eating: string | null;
}

/** The book's contents (chapters by course, with counts) and its pages of recipe cards. */
export function BookChapters(props: Props) {
    const { chapters, course, countsByCourse, data } = props;
    return (
        <div className="book-layout">
            <nav className="book-contents" aria-label="Chapters">
                <Caps className="book-contents__title">Contents</Caps>
                <button
                    type="button"
                    className={cn('book-contents__item', course === 'all' && 'book-contents__item--active')}
                    aria-pressed={course === 'all'}
                    onClick={() => props.onCourse('all')}
                >
                    <span className="book-contents__label">The whole book</span>
                    <span className="book-contents__leader" aria-hidden="true" />
                    <span className="book-contents__count">{props.filteredCount}</span>
                </button>
                {chapters.map((chapter) => (
                    <button
                        key={chapter.key}
                        type="button"
                        className={cn('book-contents__item', course === chapter.key && 'book-contents__item--active')}
                        aria-pressed={course === chapter.key}
                        disabled={(countsByCourse.get(chapter.key) ?? 0) === 0 && course !== chapter.key}
                        onClick={() => props.onCourse(chapter.key)}
                    >
                        <span className="book-contents__numeral">{chapter.numeral}</span>
                        <span className="book-contents__label">{chapter.label}</span>
                        <span className="book-contents__leader" aria-hidden="true" />
                        <span className="book-contents__count">{countsByCourse.get(chapter.key) ?? 0}</span>
                    </button>
                ))}
            </nav>

            <div className="book-pages">
                {props.shownCount === 0 ? (
                    <div className="book-empty">
                        {data.recipes.length === 0 ? (
                            // An empty book and a filtered one are different problems,
                            // so they don't share the "clear the filters" advice
                            <>
                                <p className="book-empty__line">The book is empty.</p>
                                <p className="muted">
                                    Find a recipe to add, or write one of your own, and it will appear here.
                                </p>
                            </>
                        ) : (
                            <>
                                <p className="book-empty__line">Nothing on these pages.</p>
                                <p className="muted">
                                    No recipes match.{' '}
                                    <button type="button" className="book-filters__clear" onClick={props.onClear}>
                                        Clear the filters
                                    </button>
                                </p>
                            </>
                        )}
                    </div>
                ) : (
                    chapters
                        .filter((chapter) => chapter.items.length > 0)
                        .map((chapter) => (
                            <section key={chapter.key} className="chapter" aria-label={chapter.label}>
                                <header className="chapter__head">
                                    <span className="chapter__numeral">Chapter {chapter.numeral}</span>
                                    <h3 className="chapter__title">{chapter.label}</h3>
                                </header>
                                <div className="plate-grid">
                                    {chapter.items.map((recipe) => (
                                        <div key={recipe.id} ref={revealRow} className="plate-reveal">
                                            <RecipeCard
                                                householdId={props.householdId}
                                                recipe={recipe}
                                                photoUrl={data.photoOf(recipe)}
                                                commentCount={data.commentCounts.get(recipe.id) ?? 0}
                                                madeCount={data.madeCounts.get(recipe.id) ?? 0}
                                                fit={props.fits.get(recipe.id)}
                                                kcal={props.perServing.get(recipe.id)?.kcal}
                                                eating={props.eating}
                                            />
                                        </div>
                                    ))}
                                </div>
                            </section>
                        ))
                )}
            </div>
        </div>
    );
}
