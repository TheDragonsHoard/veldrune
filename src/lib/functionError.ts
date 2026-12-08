import { FunctionsHttpError } from '@supabase/supabase-js';

/*
  An Edge Function that refuses answers with { error: "..." } in its body, but
  supabase.functions.invoke() only hands back "Edge Function returned a non-2xx
  status code". These read the function's own words, so getErrorMessage can show
  the person what actually went wrong.

  In development the function's `detail` is added in brackets: that is where a
  function says what broke (a database refusal, a missing secret), which is what
  makes a failure fixable instead of a mystery. People using the app see only
  the plain sentence the function wrote for them.
*/

interface FunctionErrorBody {
    error?: string;
    detail?: string;
}

/** The function's sentence, with its own detail in development only. */
function describe(body: FunctionErrorBody | null, fallback: string): string {
    if (!body?.error) return fallback;
    return import.meta.env.DEV && body.detail ? `${body.error} (${body.detail})` : body.error;
}

/** The function's own message, or the error's, as text. */
export async function readFunctionError(error: unknown): Promise<string> {
    if (error instanceof FunctionsHttpError) {
        const body = (await error.context.json().catch(() => null)) as FunctionErrorBody | null;
        return describe(body, error.message);
    }
    return error instanceof Error ? error.message : 'Something went wrong.';
}

/** Throws the function's own message; any other error is rethrown as it came. */
export async function throwFunctionError(error: unknown): Promise<never> {
    if (error instanceof FunctionsHttpError) {
        const body = (await error.context.json().catch(() => null)) as FunctionErrorBody | null;
        throw new Error(describe(body, error.message));
    }
    throw error;
}
