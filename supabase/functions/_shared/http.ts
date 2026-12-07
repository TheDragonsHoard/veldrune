/*
  The headers and JSON reply every function called from the app shares.

  The browser sends a preflight (OPTIONS) before each call, answered with
  corsHeaders; every reply carries them too, so the app can read the body of
  a refusal as well as a success. Functions only the database calls
  (send-push, garden-check) answer without them.
*/

export const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** A JSON reply with the CORS headers. */
export function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
}
