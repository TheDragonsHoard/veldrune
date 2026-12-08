import { json } from './http.ts';
import { reportFunctionError } from './reportFunctionError.ts';

/*
  The wrapper every Edge Function serves through (admin_function_errors_phase12,
  Dec 8, 2026). It does exactly what Deno.serve did, and if the handler throws
  something it did not catch, it writes a scrubbed report to app_errors and
  answers a plain 500 instead of an empty one.

  The report never carries the request, its headers, its body or a person: only
  the function's own name and the error's name, message and stack. The database
  strips emails, ids, tokens, query strings and long numbers again, so a message
  that happened to quote a link or an id can't land in the log.
*/

type Handler = (request: Request) => Response | Promise<Response>;

export function serve(name: string, handler: Handler): void {
    Deno.serve(async (request) => {
        try {
            return await handler(request);
        } catch (error) {
            await reportFunctionError(name, error);
            return json({ error: 'Something went wrong. Nothing was changed.' }, 500);
        }
    });
}
