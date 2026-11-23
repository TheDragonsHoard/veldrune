Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }
    if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

    const authHeader = req.headers.get('Authorization');
    const jwt = authHeader?.replace('Bearer ', '');
    if (!authHeader || !jwt) return json({ error: 'Please sign in first.' }, 401);

    let input: { eventId?: unknown; action?: unknown };
    try {
        input = await req.json();
    } catch {
        return json({ error: 'Invalid request.' }, 400);
    }

    const eventId = typeof input.eventId === 'string' ? input.eventId : null;
    const action = input.action;
    if (!eventId || (action !== 'sync' && action !== 'remove')) {
        return json({ error: 'Invalid request.' }, 400);
    }

    const url = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Acts as the signed-in user, so RLS and permission checks use their own access
    const asUser = createClient(url, anonKey, {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false },
    });

    // Service role: reads tokens and sync links, used only after the checks below pass
    const admin: AdminClient = createClient(url, serviceKey, {
        auth: { persistSession: false },
    });

    try {
        const { data: userData, error: userError } = await admin.auth.getUser(jwt);
        if (userError || !userData.user) return json({ error: 'Please sign in first.' }, 401);

        const { data: me } = await asUser
            .from('people')
            .select('id')
            .eq('user_id', userData.user.id)
            .maybeSingle();
        if (!me) return json({ error: 'No household profile found for this account.' }, 403);

        const { data: event } = await asUser
            .from('events')
            .select('id, household_id, title, starts_at, ends_at, created_by')
            .eq('id', eventId)
            .maybeSingle();
        if (!event) return json({ error: 'Event not found, or you do not have access to it.' }, 404);

        const { data: canCalendarData } = await asUser.rpc('has_permission', {
            hid: event.household_id,
            perm: 'manage_calendar',
        });
        const { data: canContentData } = await asUser.rpc('has_permission', {
            hid: event.household_id,
            perm: 'manage_content',
        });
        const canCalendar = Boolean(canCalendarData);
        const canContent = Boolean(canContentData);

        if (action === 'remove') {
            if (event.created_by !== me.id && !canContent) {
                return json(
                    { error: 'Only the creator or someone with the Everyone\'s items permission can remove this event.' },
                    403,
                );
            }
            const results = await removeEverywhere(admin, event.id as string);
            return json({ results });
        }

        if (!canCalendar) {
            return json({ error: 'You need the Calendar permission to share events.' }, 403);
        }

        const results = await syncEvent(admin, event as EventRow);
        return json({ results });
    } catch (err) {
        console.error(err);
        return json({ error: 'Something went wrong syncing this event.' }, 500);
    }
});
