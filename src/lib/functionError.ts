import { FunctionsHttpError } from '@supabase/supabase-js';

/*
  An Edge Function that refuses answers with { error: "..." } in its body, but
  supabase.functions.invoke() only hands back "Edge Function returned a non-2xx
  status code". These read the function's own words, so getErrorMessage can show
  the person what actually went wrong.
*/

/** The function's own message, or the error's, as text. */
export async function readFunctionError(error: unknown): Promise<string> {
    if (error instanceof FunctionsHttpError) {
        const body = (await error.context.json().catch(() => null)) as { error?: string } | null;
        return body?.error ?? error.message;
    }
    return error instanceof Error ? error.message : 'Something went wrong.';
}

/** Throws the function's own message; any other error is rethrown as it came. */
export async function throwFunctionError(error: unknown): Promise<never> {
    if (error instanceof FunctionsHttpError) {
        const detail = (await error.context.json().catch(() => null)) as { error?: string } | null;
        throw new Error(detail?.error ?? error.message);
    }
    throw error;
}
