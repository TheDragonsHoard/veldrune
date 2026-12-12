/*
  What the log-food dialog is holding while it is open, and the two words it
  needs about it. Split out so the dialog, the picker and the serve step can
  agree on one type without importing each other.
*/
import type { TabItem } from '../../../../components/ui';
import { recipePerServing, type Values } from '../foodMath';
import type { CustomFood, CustomRecipe, LoggedEntry } from '../foodApi';
import type { PlannedChoice } from '../plannedFood';
import type { FoodDetail, FoodSearchRow } from '../../../../../supabase/functions/_shared/fdcFood.ts';

/** Where the food comes from: the day's plan, USDA, your own foods, favourites, recent. */
export type FoodSource = 'plan' | 'search' | 'mine' | 'favorites' | 'recent';

export const SOURCE_TABS: TabItem<FoodSource>[] = [
    { key: 'search', label: 'Search' },
    { key: 'mine', label: 'My foods' },
    { key: 'favorites', label: 'Favourites' },
    { key: 'recent', label: 'Recent' },
];

export type Pick =
    | { kind: 'usda'; row: FoodSearchRow; detail: FoodDetail }
    | { kind: 'custom'; food: CustomFood }
    | { kind: 'recipe'; recipe: CustomRecipe; perServing: Values }
    | { kind: 'planned'; choice: PlannedChoice }
    | { kind: 'recent'; entry: LoggedEntry };

/** The calories line shown beside a food: "320 kcal", or that it isn't counted. */
export function kcalOf(values: Values): string {
    return values.kcal === null ? 'calories not counted' : `${Math.round(values.kcal).toLocaleString('en-US')} kcal`;
}

/** A recipe's own serving, whichever list it is shown in. */
export function recipeValues(recipe: CustomRecipe): Values {
    return recipePerServing(recipe.ingredients, recipe.servings);
}
