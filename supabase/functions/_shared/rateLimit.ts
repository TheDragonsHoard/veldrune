import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

/**
 * Counts one use of an action for a person and says whether they are still
 * under its limit (rate_limits, function_rate_limits_phase66).
 *
 * Each function that reaches outside Veldrune asks before doing any work.
 * The count is per person, action and fixed window; the database clears
 * windows that have passed, so the table stays small.
 */
export async function takeRateLimit(
    admin: SupabaseClient,
    personId: string,
    action: string,
    limit: number,
    windowSeconds: number,
): Promise<boolean> {
    const { data, error } = await admin.rpc('consume_rate_limit_for', {
        p_person: personId,
        p_action: action,
        p_limit: limit,
        p_window_seconds: windowSeconds,
    });
    if (error) throw error;
    return data === true;
}
