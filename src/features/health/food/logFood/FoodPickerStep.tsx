import { Alert, Button, FormField, Input, Spinner, Tabs, type TabItem } from '../../../../components/ui';
import { describeAmount, emptyValues, MEAL_LABELS } from '../foodMath';
import type { CustomFood, CustomRecipe, FoodFavorite, LoggedEntry } from '../foodApi';
import type { PlannedChoice } from '../plannedFood';
import type { FoodSearchRow } from '../../../../../supabase/functions/_shared/fdcFood.ts';
import { kcalOf, recipeValues, type FoodSource, type Pick } from './pick';

/**
 * The first step: find the food. Each list calls back with what was chosen and
 * the dialog decides what the choice means; this file only draws and reports.
 */
export function FoodPickerStep({
    tabs,
    source,
    onSource,
    query,
    onQuery,
    search,
    opening,
    onPickUsda,
    planned,
    foods,
    recipes,
    favorites,
    recent,
    onPick,
    onManual,
    onCancel,
}: {
    tabs: TabItem<FoodSource>[];
    source: FoodSource;
    onSource: (source: FoodSource) => void;
    query: string;
    onQuery: (query: string) => void;
    search: { loading: boolean; error: string | null; results: FoodSearchRow[] };
    opening: boolean;
    onPickUsda: (row: FoodSearchRow) => void;
    planned: PlannedChoice[];
    foods: CustomFood[];
    recipes: CustomRecipe[];
    favorites: FoodFavorite[];
    recent: LoggedEntry[];
    onPick: (pick: Pick) => void;
    onManual: () => void;
    onCancel: () => void;
}) {
    return (
        <>
            <Tabs label="Where to look" items={tabs} value={source} onChange={onSource}>
                {source === 'plan' && (
                    <div>
                        <p className="muted">Planned for this day in the Kitchen. Logging one records a serving of it.</p>
                        {planned.length === 0 && <p className="muted">Nothing planned for this day.</p>}
                        <ul className="food-results list-reset">
                            {planned.map((choice) => (
                                <li key={choice.id}>
                                    <button type="button" className="food-result" onClick={() => onPick({ kind: 'planned', choice })}>
                                        <span className="food-result__name">{choice.title}</span>
                                        <span className="food-result__meta muted">
                                            {MEAL_LABELS[choice.meal]} · {choice.values ? `${kcalOf(choice.values)} a serving` : 'not counted'}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {source === 'search' && (
                    <div className="food-search">
                        <FormField label="Search USDA" htmlFor="foodQuery" hint="Two letters or more. FoodData Central is free and public domain.">
                            <Input
                                id="foodQuery"
                                type="search"
                                value={query}
                                onChange={(event) => onQuery(event.target.value)}
                                placeholder="Oatmeal, milk, banana…"
                                autoComplete="off"
                            />
                        </FormField>
                        {opening && <Spinner />}
                        {query.trim().length >= 2 && search.loading && <p className="muted">Looking…</p>}
                        {search.error && <Alert tone="error">{search.error}</Alert>}
                        {query.trim().length >= 2 && !search.loading && !search.error && search.results.length === 0 && (
                            <p className="muted">Nothing found. Add it by hand?</p>
                        )}
                        {search.results.length > 0 && (
                            <ul className="food-results list-reset">
                                {search.results.map((row) => (
                                    <li key={row.fdcId}>
                                        <button type="button" className="food-result" onClick={() => void onPickUsda(row)}>
                                            <span className="food-result__name">{row.description}</span>
                                            <span className="food-result__meta muted">
                                                {row.brand ? `${row.brand} · ` : ''}
                                                {kcalOf(row.per100)} per 100 g
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <p className="muted food-credit">
                            Food data from USDA FoodData Central (U.S. Department of Agriculture, Agricultural Research Service). Values are per 100 g; you say how much you ate next.
                        </p>
                    </div>
                )}

                {source === 'mine' && (
                    <div>
                        {foods.length === 0 ? (
                            <p className="muted">
                                No foods of your own yet. Use “Add a food of my own” below, and it will be here next time.
                            </p>
                        ) : (
                            <ul className="food-results list-reset">
                                {foods.map((food) => (
                                    <li key={food.id}>
                                        <button type="button" className="food-result" onClick={() => onPick({ kind: 'custom', food })}>
                                            <span className="food-result__name">{food.name}</span>
                                            <span className="food-result__meta muted">
                                                {food.brand ? `${food.brand} · ` : ''}1 {food.servingUnit}: {kcalOf(food.values)}
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {recipes.length > 0 && (
                            <>
                                <h3 className="food-subhead">My recipes</h3>
                                <ul className="food-results list-reset">
                                    {recipes.map((recipe) => (
                                        <li key={recipe.id}>
                                            <button
                                                type="button"
                                                className="food-result"
                                                onClick={() => onPick({ kind: 'recipe', recipe, perServing: recipeValues(recipe) })}
                                            >
                                                <span className="food-result__name">{recipe.name}</span>
                                                <span className="food-result__meta muted">
                                                    {recipe.servings} serving{recipe.servings === 1 ? '' : 's'} ·{' '}
                                                    {kcalOf(recipeValues(recipe))} a serving
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </div>
                )}

                {source === 'favorites' && (
                    <div>
                        {favorites.length === 0 ? (
                            <p className="muted">Nothing saved yet. Tick “Keep in favourites” when you log something you eat often.</p>
                        ) : (
                            <ul className="food-results list-reset">
                                {favorites.map((favorite) => {
                                    const custom = foods.find((food) => food.id === favorite.customFoodId);
                                    const recipe = recipes.find((item) => item.id === favorite.customRecipeId);
                                    return (
                                        <li key={favorite.id}>
                                            <button
                                                type="button"
                                                className="food-result"
                                                onClick={() => {
                                                    if (custom) {
                                                        onPick({ kind: 'custom', food: custom });
                                                    } else if (recipe) {
                                                        onPick({ kind: 'recipe', recipe, perServing: recipeValues(recipe) });
                                                    } else if (favorite.fdcId) {
                                                        void onPickUsda({
                                                            fdcId: favorite.fdcId,
                                                            description: favorite.name,
                                                            brand: null,
                                                            dataType: null,
                                                            per100: emptyValues(),
                                                        });
                                                    }
                                                }}
                                            >
                                                <span className="food-result__name">{favorite.name}</span>
                                                <span className="food-result__meta muted">
                                                    {describeAmount(favorite.defaultAmount, favorite.defaultUnit)}
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                )}

                {source === 'recent' && (
                    <div>
                        {recent.length === 0 ? (
                            <p className="muted">Nothing logged yet. Once you log a few things they'll be here.</p>
                        ) : (
                            <ul className="food-results list-reset">
                                {recent.map((entry) => (
                                    <li key={entry.id}>
                                        <button type="button" className="food-result" onClick={() => onPick({ kind: 'recent', entry })}>
                                            <span className="food-result__name">{entry.description}</span>
                                            <span className="food-result__meta muted">
                                                {describeAmount(entry.amount, entry.unit)} · {kcalOf(entry.values)}
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}
            </Tabs>

            <div className="dialog__actions food-log-dialog__foot">
                <Button variant="ghost" onClick={onManual}>
                    Add a food of my own
                </Button>
                <Button variant="ghost" onClick={onCancel}>
                    Cancel
                </Button>
            </div>
        </>
    );
}
