import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn';
import type { Recipe, RecipeIngredient } from './kitchenApi';
import { courseLabelOf } from './recipeUtils';

interface RecipeCardProps {
    householdId: string;
    recipe: Recipe;
    ingredients: RecipeIngredient[];
}

export function RecipeCard({ householdId, recipe, ingredients }: RecipeCardProps) {
    const preview = ingredients.slice(0, 3).map((i) => i.name);
    const more = ingredients.length - preview.length;

    return (
        <Link to={`/h/${householdId}/kitchen/${recipe.id}`} className="book-card">
            <span className="book-card__course">{courseLabelOf(recipe)}</span>
            <span className="book-card__title">{recipe.title}</span>

            <span className="book-card__meta muted">
        {recipe.servings ? `Serves ${recipe.servings} · ` : ''}
                {ingredients.length} ingredient{ingredients.length === 1 ? '' : 's'}
      </span>

            {preview.length > 0 && (
                <span className="book-card__preview muted">
          {preview.join(', ')}
                    {more > 0 ? ` and ${more} more` : ''}
        </span>
            )}

            <span className={cn('book-card__status', recipe.status === 'house' && 'pill pill--warn')}>
        {recipe.status === 'house' ? 'House' : 'To try'}
      </span>
        </Link>
    );
}
