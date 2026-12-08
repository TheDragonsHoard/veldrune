import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

/*
  An Edge Function's own error report (admin_function_errors_phase12).
  report_function_error() is the service role's alone: it is not callable by
  the app, and the function name is the only identifier sent.

  Logging must never change what the caller sees, so every failure here is
  swallowed: a broken log is still better than a broken answer.
*/

let client: SupabaseClient | null = null;

function errorText(error: unknown): { message: string; stack: string | null } {
    if (error instanceof Error) {
        return { message: `${error.name}: ${error.message}`, stack: error.stack ?? null };
    }
    if (typeof error === 'string') return { message: error, stack: null };
    return { message: 'Unknown function error', stack: null };
}

export async function reportFunctionError(functionName: string, error: unknown): Promise<void> {
    try {
        const url = Deno.env.get('SUPABASE_URL');
        const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        if (!url || !key) return;

        client ??= createClient(url, key, { auth: { persistSession: false } });
        const { message, stack } = errorText(error);

        await client.rpc('report_function_error', {
            p_function: functionName,
            p_message: message.slice(0, 500),
            p_stack: stack ? stack.slice(0, 4000) : null,
        });
    } catch {
        // See above: the log is never allowed to break the answer.
    }
}
