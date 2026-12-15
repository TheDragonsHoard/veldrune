import { supabase } from '../../lib/supabase';

/*
  Calls an admin_* function that src/lib/database.types.ts doesn't list yet
  (stage3b_admin_gaps). The generated types follow the live database, so they
  catch up when the migration is applied and the types are regenerated
  (`npx supabase gen types …`); until then this keeps the call typed at the
  edges without hand-editing the generated file. The database still checks
  is_platform_admin() in every one of these functions.
*/

type Answer<T> = { data: T | null; error: unknown };
type UntypedRpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<Answer<unknown>> };

/** Said in place of PostgREST's text when a page needs a migration that isn't applied yet. */
export const NEEDS_MIGRATION =
    'This part of Veldrune needs the latest database update. Apply the pending migrations, then reload.';

/**
 * True when the database has no such function yet: PostgREST answers PGRST202
 * ("Could not find the function … in the schema cache") until the migration
 * that adds it is applied.
 */
export function isMissingFunction(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const { code, message } = err as { code?: unknown; message?: unknown };
    return code === 'PGRST202' || (typeof message === 'string' && /could not find the function/i.test(message));
}

/** Throws the database's error, except a missing function, which is said in plain words. */
export async function adminRpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await (supabase as unknown as UntypedRpc).rpc(fn, args);
    if (error) {
        if (isMissingFunction(error)) throw Object.assign(new Error(NEEDS_MIGRATION), { code: 'PGRST202' });
        throw error;
    }
    return data as T;
}
