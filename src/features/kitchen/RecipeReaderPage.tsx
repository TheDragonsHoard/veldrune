import { Link, useParams } from 'react-router-dom';
import { Alert, Spinner, Stack } from '../../components/ui';
import { TailorPanel } from '../health/TailorPanel';
import { HouseholdShell } from '../households/HouseholdShell';
import { NutritionPanel } from '../nutrition/NutritionPanel';
import type { Recipe } from './kitchenApi';
import { LowAfterCooking } from './LowAfterCooking';
import { MadeItGallery } from './MadeItGallery';
import { FolioHeader } from './recipe/FolioHeader';
import { IngredientsSection } from './recipe/IngredientsSection';
import { MethodSection, VariationsSection } from './recipe/MethodSection';
import { RecipeActions } from './recipe/RecipeActions';
import { RecipeForm } from './RecipeForm';
import { RecipeDiscussion } from './RecipeDiscussion';
import { useRecipeReader } from './useRecipeReader';
import { useRecipes, type RecipesData } from './useRecipes';

export function RecipeReaderPage() {
    const { recipeId = '' } = useParams<{ recipeId: string }>();
    return (
        <HouseholdShell>
            {/* Keyed by recipe, so ticks and edit mode start fresh on each recipe */}
            {(household) => <Reader key={recipeId} householdId={household.id} recipeId={recipeId} />}
        </HouseholdShell>
    );
}

function Reader({ householdId, recipeId }: { householdId: string; recipeId: string }) {
    const data = useRecipes(householdId);

    if (data.loading) {
        return (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }

    if (data.error) {
        return <Alert tone="error">{data.error}</Alert>;
    }

    const recipe = data.recipes.find((r) => r.id === recipeId);
    const bookLink = `/h/${householdId}/kitchen?tab=book`;

    if (!recipe) {
        return (
            <Stack gap="md">
                <Alert tone="error">That recipe isn't in this household's book.</Alert>
                <Link to={bookLink} className="link">
                    ← Back to the recipe book
                </Link>
            </Stack>
        );
    }

    return <RecipeView key={recipe.id} householdId={householdId} recipe={recipe} data={data} />;
}

function RecipeView({ householdId, recipe, data }: { householdId: string; recipe: Recipe; data: RecipesData }) {
    const r = useRecipeReader(householdId, recipe, data);

    return (
        <Stack gap="lg">
            <Link to={r.bookLink} className="link">
                ← Back to the recipe book
            </Link>

            <article className="folio">
                <FolioHeader recipe={recipe} photoUrl={r.photoUrl} bookLink={r.bookLink} original={r.original} addedBy={r.addedBy} />

                {r.notice && <Alert tone={r.notice.tone}>{r.notice.text}</Alert>}
                {r.lowAfterCook.length > 0 && (
                    <LowAfterCooking
                        householdId={householdId}
                        recipeTitle={recipe.title}
                        items={r.lowAfterCook}
                        storeId={r.storeId || null}
                        onDone={(message) => {
                            r.setLowAfterCook([]);
                            if (message) r.setNotice({ tone: 'success', text: message });
                        }}
                    />
                )}

                {r.mode !== 'read' ? (
                    <div className="folio__sheet">
                        <h3 className="section-title">
                            {r.mode === 'edit' ? 'Edit this recipe' : 'Make your own version'}
                        </h3>
                        <RecipeForm
                            householdId={householdId}
                            defaultStatus="to_try"
                            canHouse={r.canManage}
                            mode={r.mode}
                            initial={{ recipe, ingredients: r.ingredients, photoUrl: r.photoUrl }}
                            onSave={r.mode === 'edit' ? r.handleUpdate : r.handleVariation}
                            onCancel={() => r.setMode('read')}
                        />
                    </div>
                ) : (
                    <>
                        <RecipeActions
                            householdId={householdId}
                            recipe={recipe}
                            canEdit={r.canEdit}
                            canManage={r.canManage}
                            canDelete={r.canDelete}
                            busy={r.busy}
                            onVariation={() => r.setMode('variation')}
                            onEdit={() => r.setMode('edit')}
                            onStatus={(next) => void r.handleStatus(next)}
                            onDelete={() => void r.handleDelete()}
                            onCooked={(result) => {
                                r.setNotice({ tone: 'success', text: result.message });
                                r.setLowAfterCook(result.low);
                            }}
                        />

                        {r.anyNeeds && (
                            <TailorPanel
                                profiles={r.profiles}
                                eating={r.who.eating}
                                everyone={r.who.everyone}
                                onToggle={r.who.toggle}
                                onEveryone={r.who.setEveryone}
                                ingredients={r.preview.ingredients}
                                perServing={r.nutrition?.servings ? r.nutrition.perServing : null}
                                hint="Use Swap beside an ingredient to see the recipe without it."
                            />
                        )}

                        <div className="folio__body">
                            <IngredientsSection
                                ingredients={r.ingredients}
                                stock={r.pantryStock}
                                ticked={r.ticked}
                                onToggleTick={r.toggleTick}
                                onClearTicks={r.clearTicks}
                                swaps={r.swaps}
                                onSwap={r.chooseSwap}
                                onUndoSwaps={r.undoSwaps}
                                versionTitle={r.versionTitle}
                                onSaveVersion={r.handleSaveVersion}
                                eating={r.who.eating}
                                problems={r.problems}
                                myPersonId={data.myPersonId}
                                stores={data.stores}
                                storeId={r.storeId}
                                onStoreChange={r.setStoreId}
                                addingMissing={r.busy === 'list'}
                                onAddMissing={r.handleAddMissing}
                            />

                            <MethodSection steps={r.shownSteps} swapStepCount={r.swapStepCount} />
                        </div>

                        {r.nutrition && r.nutritionData && (
                            <NutritionPanel
                                householdId={householdId}
                                nutrition={r.nutrition}
                                ownNames={new Set(r.nutritionData.matches.keys())}
                                swapped={r.swaps.size > 0}
                            />
                        )}

                        <VariationsSection variations={r.variations} bookLink={r.bookLink} names={data.names} />
                    </>
                )}

                {r.mode === 'read' && (
                    <MadeItGallery
                        householdId={householdId}
                        recipeId={recipe.id}
                        recipeTitle={recipe.title}
                        coverPath={recipe.photo_path}
                        names={data.names}
                        myPersonId={data.myPersonId}
                        canEditRecipe={r.canEdit}
                        canModerate={r.canManage}
                        onCoverChanged={data.refresh}
                    />
                )}

                <RecipeDiscussion
                    recipeId={recipe.id}
                    recipeTitle={recipe.title}
                    names={data.names}
                    myPersonId={data.myPersonId}
                    canModerate={r.canManage}
                />
            </article>
        </Stack>
    );
}
