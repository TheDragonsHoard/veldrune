import { supabase } from '../../lib/supabase';

export interface RecipeComment {
    id: string;
    recipe_id: string;
    person_id: string;
    body: string;
    created_at: string;
    edited_at: string | null;
}

const COLUMNS = 'id, recipe_id, person_id, body, created_at, edited_at';

/** The discussion on one recipe, oldest first. */
export async function fetchComments(recipeId: string): Promise<RecipeComment[]> {
    const { data, error } = await supabase
        .from('recipe_comments')
        .select(COLUMNS)
        .eq('recipe_id', recipeId)
        .order('created_at');
    if (error) throw error;
    return (data ?? []) as RecipeComment[];
}

/** How many comments each recipe has, for the book's cards. */
export async function fetchCommentCounts(householdId: string): Promise<Map<string, number>> {
    const { data, error } = await supabase
        .from('recipe_comments')
        .select('recipe_id')
        .eq('household_id', householdId);
    if (error) throw error;

    const counts = new Map<string, number>();
    for (const row of (data ?? []) as { recipe_id: string }[]) {
        counts.set(row.recipe_id, (counts.get(row.recipe_id) ?? 0) + 1);
    }
    return counts;
}

export async function addComment(recipeId: string, body: string): Promise<RecipeComment> {
    const { data, error } = await supabase.rpc('add_recipe_comment', {
        recipe_id_input: recipeId,
        body_input: body,
    });
    if (error) throw error;
    return data as RecipeComment;
}

export async function editComment(commentId: string, body: string): Promise<RecipeComment> {
    const { data, error } = await supabase.rpc('edit_recipe_comment', {
        comment_id_input: commentId,
        body_input: body,
    });
    if (error) throw error;
    return data as RecipeComment;
}

/** Your own comments, or any comment with Everyone's items. */
export async function deleteComment(commentId: string): Promise<void> {
    const { error } = await supabase.rpc('delete_recipe_comment', { comment_id_input: commentId });
    if (error) throw error;
}

/** Clears your bell notification for this recipe's discussion. */
export async function markRecipeRead(recipeId: string): Promise<void> {
    const { error } = await supabase.rpc('mark_recipe_read', { recipe_id_input: recipeId });
    if (error) throw error;
}

/**
 * Calls onChange when a comment on this recipe is added, edited, or deleted.
 * Deletes can't be filtered by recipe in Realtime, so any delete triggers it;
 * a reload of one recipe's comments is cheap. Returns a cleanup function.
 */
export function subscribeToComments(recipeId: string, onChange: () => void): () => void {
    const filter = `recipe_id=eq.${recipeId}`;
    const channel = supabase
        .channel(`recipe-comments:${recipeId}:${crypto.randomUUID()}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'recipe_comments', filter }, onChange)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'recipe_comments', filter }, onChange)
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'recipe_comments' }, onChange)
        .subscribe();

    return () => {
        void supabase.removeChannel(channel);
    };
}
