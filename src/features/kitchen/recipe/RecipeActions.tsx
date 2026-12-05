import { Button } from '../../../components/ui';
import { ShareDialog } from '../../messages/ShareDialog';
import { CookDialog } from '../CookDialog';
import type { CookResult } from '../cookingApi';
import type { Recipe } from '../kitchenApi';

interface RecipeActionsProps {
    householdId: string;
    recipe: Pick<Recipe, 'id' | 'title' | 'status'>;
    canEdit: boolean;
    canManage: boolean;
    canDelete: boolean;
    /** Which action is running, so only its button shows a spinner. */
    busy: string | null;
    onVariation: () => void;
    onEdit: () => void;
    onStatus: (next: 'to_try' | 'house') => void;
    onDelete: () => void;
    onCooked: (result: CookResult) => void;
}

/** Make a variation, We made this, Edit, move between lists, Share and Delete. */
export function RecipeActions({
    householdId,
    recipe,
    canEdit,
    canManage,
    canDelete,
    busy,
    onVariation,
    onEdit,
    onStatus,
    onDelete,
    onCooked,
}: RecipeActionsProps) {
    return (
        <div className="folio__actions">
            <Button size="sm" onClick={onVariation}>
                Make a variation
            </Button>
            <CookDialog
                householdId={householdId}
                recipeId={recipe.id}
                recipeTitle={recipe.title}
                onCooked={onCooked}
            />
            {canEdit && (
                <Button variant="secondary" size="sm" onClick={onEdit}>
                    Edit recipe
                </Button>
            )}
            {canManage && recipe.status === 'to_try' && (
                <Button variant="ghost" size="sm" loading={busy === 'status'} onClick={() => onStatus('house')}>
                    Make house recipe
                </Button>
            )}
            {canManage && recipe.status === 'house' && (
                <Button variant="ghost" size="sm" loading={busy === 'status'} onClick={() => onStatus('to_try')}>
                    Move to try list
                </Button>
            )}
            <ShareDialog kind="recipe" id={recipe.id} title={recipe.title} />
            {canDelete && (
                <Button variant="ghost" size="sm" loading={busy === 'delete'} onClick={onDelete}>
                    Delete
                </Button>
            )}
        </div>
    );
}
