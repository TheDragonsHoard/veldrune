import { useCallback } from 'react';
import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';

export interface RecipeBook {
    id: string;
    household_id: string;
    name: string;
    created_by: string | null;
    created_at: string;
}

const NO_BOOKS: RecipeBook[] = [];

/** A household's recipe books, shared by the Kitchen overview and the book. */
export function useRecipeBooks(householdId: string) {
    const load = useCallback(async () => {
        const { data, error } = await supabase
            .from('recipe_books')
            .select('id, household_id, name, created_by, created_at')
            .eq('household_id', householdId)
            .order('name');
        if (error) throw error;
        return (data ?? []) as RecipeBook[];
    }, [householdId]);
    const { data, loading, error, refresh } = useAsyncData(['recipe-books', householdId], load);
    return { books: data ?? NO_BOOKS, loading, error, refresh };
}

export async function saveRecipeBook(householdId: string, name: string): Promise<string> {
    const personId = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('recipe_books')
        .insert({ household_id: householdId, name: name.trim(), created_by: personId })
        .select('id')
        .single();
    if (error) throw error;
    return (data as { id: string }).id;
}

export async function renameRecipeBook(bookId: string, name: string): Promise<void> {
    const { error } = await supabase.from('recipe_books').update({ name: name.trim() }).eq('id', bookId);
    if (error) throw error;
}

/** The recipes in it stay in the book, unfiled; nothing is deleted. */
export async function deleteRecipeBook(bookId: string): Promise<void> {
    const { error } = await supabase.from('recipe_books').delete().eq('id', bookId);
    if (error) throw error;
}

/** Files a recipe in a book, or takes it out with null. */
export async function setRecipeBook(recipeId: string, bookId: string | null): Promise<void> {
    const { error } = await supabase.rpc('set_recipe_book', {
        recipe_id_input: recipeId,
        book_id_input: sqlNull(bookId),
    });
    if (error) throw error;
}
