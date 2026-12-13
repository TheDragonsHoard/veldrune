import { Link } from 'react-router-dom';
import { Caps } from '../../../components/ui';
import { ExternalLinkIcon } from '../../../components/icons';
import { DIET_LABELS, formatMinutes } from '../categories';
import { totalMinutes, type Recipe } from '../kitchenApi';
import { courseLabelOf, cuisineLabelOf, monogramOf } from '../recipeUtils';

interface Props {
    recipe: Recipe;
    photoUrl: string | null | undefined;
    bookLink: string;
    /** The recipe this one was adapted from, when it's still in the book. */
    original: Recipe | undefined;
    addedBy: string | undefined;
}

/** The recipe page's title spread: photo or monogram, course, title, times, diets and where it came from. */
export function FolioHeader({ recipe, photoUrl, bookLink, original, addedBy }: Props) {
    const cuisine = cuisineLabelOf(recipe);
    const times = [
        { label: 'Prep', value: formatMinutes(recipe.prep_minutes) },
        { label: 'Cook', value: formatMinutes(recipe.cook_minutes) },
        { label: 'Total', value: formatMinutes(totalMinutes(recipe)) },
        { label: 'Serves', value: recipe.servings ? String(recipe.servings) : null },
    ].filter((t) => t.value);

    return (
        <header className="folio__hero">
            <div className="folio__image">
                {photoUrl ? (
                    <img src={photoUrl} alt={recipe.title} />
                ) : (
                    <span className="folio__monogram" aria-hidden="true">
                        {monogramOf(recipe.title)}
                    </span>
                )}
            </div>

            <div className="folio__titling">
                <p className="folio__kicker">
                    {courseLabelOf(recipe)}
                    {cuisine && <> · {cuisine}</>}
                    {recipe.status === 'house' && <Caps as="span" className="folio__seal">House recipe</Caps>}
                </p>
                <h1 className="folio__title">{recipe.title}</h1>
                {recipe.description && <p className="folio__description">{recipe.description}</p>}

                {times.length > 0 && (
                    <dl className="folio__times">
                        {times.map((t) => (
                            <div key={t.label}>
                                <dt>{t.label}</dt>
                                <dd>{t.value}</dd>
                            </div>
                        ))}
                    </dl>
                )}

                {recipe.diets.length > 0 && (
                    <p className="folio__diets">
                        {recipe.diets.map((d) => (
                            <span key={d} className="diet-mark">
                                {DIET_LABELS[d]}
                            </span>
                        ))}
                    </p>
                )}

                <p className="folio__provenance">
                    {addedBy && <span>Added by {addedBy}</span>}
                    {recipe.based_on_id && (
                        <span>
                            Adapted from{' '}
                            {original ? (
                                <Link to={`${bookLink}/${original.id}`} className="link">
                                    {original.title}
                                </Link>
                            ) : (
                                'a recipe no longer in the book'
                            )}
                        </span>
                    )}
                    {recipe.source_url && (
                        <a className="link" href={recipe.source_url} target="_blank" rel="noopener noreferrer">
                            Original source <ExternalLinkIcon />
                        </a>
                    )}
                </p>
            </div>
        </header>
    );
}
