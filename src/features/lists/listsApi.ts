import { supabase } from '../../lib/supabase';
import { fetchMyPersonId } from '../calendar/calendarApi';

export interface SharedList {
    id: string;
    name: string;
    created_by: string;
    created_at: string;
}

export interface ListItem {
    id: string;
    list_id: string;
    text: string;
    checked_at: string | null;
    created_by: string;
    created_at: string;
}

/** The household's shared lists, oldest first. */
export async function fetchLists(householdId: string): Promise<SharedList[]> {
    const { data, error } = await supabase
        .from('lists')
        .select('id, name, created_by, created_at')
        .eq('household_id', householdId)
        .eq('scope', 'household')
        .order('created_at');
    if (error) throw error;
    return (data ?? []) as SharedList[];
}

/** Every item on the given lists, oldest first. */
export async function fetchListItems(listIds: string[]): Promise<ListItem[]> {
    if (listIds.length === 0) return [];
    const { data, error } = await supabase
        .from('list_items')
        .select('id, list_id, text, checked_at, created_by, created_at')
        .in('list_id', listIds)
        .order('created_at');
    if (error) throw error;
    return (data ?? []) as ListItem[];
}

/** Creates a household list and returns its id. */
export async function createList(householdId: string, name: string): Promise<string> {
    const personId = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('lists')
        .insert({
            household_id: householdId,
            scope: 'household',
            name: name.trim(),
            created_by: personId,
        })
        .select('id')
        .single();
    if (error) throw error;
    return data.id as string;
}

export async function renameList(listId: string, name: string): Promise<void> {
    const { error } = await supabase.from('lists').update({ name: name.trim() }).eq('id', listId);
    if (error) throw error;
}

/** Deletes the list and everything on it. */
export async function deleteList(listId: string): Promise<void> {
    const { error } = await supabase.from('lists').delete().eq('id', listId);
    if (error) throw error;
}

export async function addListItem(listId: string, text: string): Promise<void> {
    const personId = await fetchMyPersonId();
    const { error } = await supabase.from('list_items').insert({
        list_id: listId,
        text: text.trim(),
        created_by: personId,
    });
    if (error) throw error;
}

export async function setListItemChecked(itemId: string, checked: boolean): Promise<void> {
    const personId = checked ? await fetchMyPersonId() : null;
    const { error } = await supabase
        .from('list_items')
        .update({
            checked_at: checked ? new Date().toISOString() : null,
            checked_by: personId,
        })
        .eq('id', itemId);
    if (error) throw error;
}

export async function deleteListItem(itemId: string): Promise<void> {
    const { error } = await supabase.from('list_items').delete().eq('id', itemId);
    if (error) throw error;
}

/** Removes every checked item on one list. Returns how many were removed. */
export async function clearCheckedListItems(listId: string): Promise<number> {
    const { data, error } = await supabase.rpc('clear_checked_list_items', {
        list_id_input: listId,
    });
    if (error) throw error;
    return (data as number) ?? 0;
}
