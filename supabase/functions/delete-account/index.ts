/*
  delete-account: deletes the signed-in person's Veldrune account
  (account_phase46.sql). Account > Delete my account calls it.

    POST { confirm: 'delete my account' }   signed in

  1. Revokes their Google Calendar link at Google (best effort).
  2. close_my_account(), as the person: refuses if they're the only Host of a
     household where others have logins; otherwise deletes households where
     nobody else has a login, leaves the rest, removes their own things and
     renames them "Former member".
  3. Removes the stored files (recipe photos, message attachments) of any
     household that was deleted.
  4. Deletes their sign-in, so the email can't sign in to this account again.

  Uses the service role only for steps 1, 3 and 4. Safe to retry: if a later
  step fails, calling it again finishes the job.
*/
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

/** Every file under a folder, however deep (Storage lists one level at a time). */
async function filesUnder(admin: SupabaseClient, bucket: string, prefix: string): Promise<string[]> {
    const found: string[] = [];
    const folders = [prefix];
    while (folders.length) {
        const folder = folders.pop()!;
        for (let offset = 0; ; offset += 1000) {
            const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 1000, offset });
            if (error || !data?.length) break;
            for (const entry of data) {
                const full = `${folder}/${entry.name}`;
                // Folders have no id
                if (entry.id) found.push(full);
                else folders.push(full);
            }
            if (data.length < 1000) break;
        }
    }
    return found;
}

async function removeFolder(admin: SupabaseClient, bucket: string, prefix: string): Promise<void> {
    const files = await filesUnder(admin, bucket, prefix);
    for (let i = 0; i < files.length; i += 100) {
        await admin.storage.from(bucket).remove(files.slice(i, i + 100));
    }
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);

    const url = Deno.env.get('SUPABASE_URL')!;
    const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
        auth: { persistSession: false },
        global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: userData } = await asCaller.auth.getUser();
    const user = userData.user;
    if (!user) return json({ error: 'Please sign in.' }, 401);

    let body: { confirm?: string };
    try {
        body = await req.json();
    } catch {
        return json({ error: 'Send JSON.' }, 400);
    }
    if (body.confirm !== 'delete my account') return json({ error: 'Confirm that you want to delete your account.' }, 400);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

    // 1. Google: revoke the link while we still know it (close_my_account removes the row)
    const { data: person } = await admin.from('people').select('id').eq('user_id', user.id).maybeSingle();
    if (person) {
        const { data: links } = await admin.from('calendar_connections').select('refresh_token').eq('person_id', person.id);
        for (const link of links ?? []) {
            await fetch('https://oauth2.googleapis.com/revoke', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({ token: link.refresh_token }),
                signal: AbortSignal.timeout(5_000),
            }).catch(() => undefined);
        }
    }

    // 2. The database, as the person
    const { data: closed, error: closeError } = await asCaller.rpc('close_my_account');
    if (closeError) return json({ error: closeError.message }, 400);
    const gone = (closed ?? {}) as { households?: string[]; conversations?: string[] };

    // 3. Files of deleted households
    try {
        for (const hid of gone.households ?? []) {
            await removeFolder(admin, 'recipe-photos', hid);
            await removeFolder(admin, 'plant-photos', hid);
        }
        for (const cid of gone.conversations ?? []) await removeFolder(admin, 'message-attachments', cid);
    } catch (error) {
        console.error('delete-account: removing files failed', error);
    }

    // 4. The sign-in
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) return json({ error: `Your data was removed, but the sign-in wasn't: ${deleteError.message}. Try again.` }, 500);

    return json({ deleted: true, householdsDeleted: (gone.households ?? []).length });
});
