import { createClient } from 'npm:@supabase/supabase-js@2';
import { signState } from '../_shared/state.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        const token = req.headers.get('Authorization')?.replace('Bearer ', '');
        if (!token) return json({ error: 'Please sign in first.' }, 401);

        const admin = createClient(
            Deno.env.get('SUPABASE_URL')!,
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
            { auth: { persistSession: false } },
        );

        const { data: userData, error: userError } = await admin.auth.getUser(token);
        if (userError || !userData.user) return json({ error: 'Please sign in first.' }, 401);

        const { data: person } = await admin
            .from('people')
            .select('id')
            .eq('user_id', userData.user.id)
            .maybeSingle();
        if (!person) return json({ error: 'Create a household before connecting a calendar.' }, 400);

        // The household where this person has the Calendar permission
        const { data: householdId, error: hidError } = await admin.rpc(
            'person_calendar_household',
            { pid: person.id },
        );
        if (hidError) throw hidError;
        if (!householdId) {
            return json(
                { error: 'You need the Calendar permission in a household to connect a calendar.' },
                403,
            );
        }

        // Rate-limited per person, so the consent screen can't be opened without end
        if (!(await takeRateLimit(admin, person.id, 'google_calendar_connect', 10, 3600))) {
            return json({ error: 'You have connected a calendar a lot this hour. Try again later.' }, 429);
        }

        const state = await signState(
            {
                personId: person.id,
                householdId: householdId as string,
                exp: Date.now() + 10 * 60 * 1000,
            },
            Deno.env.get('STATE_SECRET')!,
        );

        const params = new URLSearchParams({
            client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
            redirect_uri: `${Deno.env.get('SUPABASE_URL')}/functions/v1/google-calendar-callback`,
            response_type: 'code',
            scope: 'openid email https://www.googleapis.com/auth/calendar.events',
            access_type: 'offline',
            prompt: 'consent',
            state,
        });

        return json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params}` });
    } catch (err) {
        console.error(err);
        return json({ error: 'Something went wrong starting the connection.' }, 500);
    }
});
