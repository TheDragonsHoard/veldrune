import { COURSE_LABELS, type Course } from './courses';
import type { Recipe, RecipeIngredient } from './kitchenApi';

export type CourseKey = Course | 'unsorted';

export function courseKey(recipe: Recipe): CourseKey {
    return recipe.course ?? 'unsorted';
}

export function courseLabelOf(recipe: Recipe): string {
    return recipe.course ? COURSE_LABELS[recipe.course] : 'Not sorted';
}

/** Every word in the query must appear in the title, course, or an ingredient. */
export function matchesQuery(
    recipe: Recipe,
    ingredients: RecipeIngredient[],
    query: string,
): boolean {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return true;

    const haystack = [recipe.title, courseLabelOf(recipe), ...ingredients.map((i) => i.name)]
        .join(' ')
        .toLowerCase();

    return terms.every((term) => haystack.includes(term));
}

/** Each line of the method becomes one numbered step. */
export function stepsOf(instructions: string | null): string[] {
    if (!instructions) return [];
    return instructions
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
}

/** One ingredient per line, written as "name | quantity". */
export function parseIngredients(text: string): { name: string; quantity: string }[] {
    return text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
            const [name, ...rest] = line.split('|');
            return { name: name.trim(), quantity: rest.join('|').trim() };
        })
        .filter((ing) => ing.name.length > 0);
}

export function formatIngredientLines(ingredients: RecipeIngredient[]): string {
    return ingredients
        .map((ing) => (ing.quantity ? `${ing.name} | ${ing.quantity}` : ing.name))
        .join('\n');
}
