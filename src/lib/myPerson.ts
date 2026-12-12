/*
  The signed-in person's row in people, cached for the whole sign-in.

  This used to live in features/calendar/calendarApi.ts, so every feature that
  needed the person id imported the calendar. It is not a calendar concern: it
  is the answer to "who am I", which nearly every API module needs. The
  definition lives here now; calendarApi re-exports it for the callers that
  still import it from there, and new code should import from lib/myPerson.
*/
import { queryClient } from './queryClient';
import { supabase } from './supabase';
import { useAsyncData } from './useAsyncData';

/**
 * The signed-in user's row in people. Cached for the whole sign-in, since it
 * never changes while signed in; the cache is cleared when the person changes
 * (AuthProvider).
 */
export function fetchMyPersonId(): Promise<string> {
    return queryClient.fetchQuery({
        queryKey: ['me', 'person-id'],
        queryFn: loadMyPersonId,
        staleTime: Infinity,
    });
}

/** The loader itself, for a query that already owns the ['me', 'person-id'] key. */
export async function loadMyPersonId(): Promise<string> {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) throw userError;
    if (!userData.user) throw new Error('You need to sign in again.');

    const { data, error } = await supabase
        .from('people')
        .select('id')
        .eq('user_id', userData.user.id)
        .single();
    if (error) throw error;
    return data.id;
}

/**
 * The signed-in person's id as data, sharing fetchMyPersonId()'s cache entry.
 * It must not call fetchMyPersonId(): a query can't await its own key.
 */
export function useMyPersonId() {
    return useAsyncData(['me', 'person-id'], loadMyPersonId, undefined, { staleTime: Infinity });
}
