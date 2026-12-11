/*
  offer-sources: the weekly offers adapters, run on the server only
  (offers build, part 3, Dec 10, 2026).

  The browser never writes an offer. It sends what the person typed or read
  from a flyer on their phone; this function checks the caller belongs to the
  household and that the store is the household's own, runs the adapter
  (_shared/offerAdapters.ts), writes the offers as the service role with the
  caller as created_by, and records the run in offer_source_runs. Each offer's
  price reaches the price history through the database's own trigger.

  POST JSON, signed in:
    { action: 'status' }
        -> { visionReader, licensedFeed }   which paid sources are switched on
    { action: 'save', householdId, source: 'manual', storeId?, storeName?, offers: [...] }
    { action: 'save', householdId, source: 'flyer_upload', storeId?, storeName?,
      validFrom?, validTo?, linesRead, storagePath?, lines: [...] }
        -> { saved, skipped, uploadId? }
    { action: 'purge' }        the daily tidy's step: remove photos past retention
        -> { purged }          called by the database with x-offer-secret, never by a person

  Secrets (none needed for the free adapters):
    OFFER_VISION_KEY      the paid flyer reader, when it is chosen (owner decision 4)
    LICENSED_OFFERS_KEY   a licensed store feed, when one is chosen
  Neither value is ever read into a reply; only whether it is set.
*/
import { serve } from '../_shared/serve.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';
import {
    ADAPTERS,
    DEFAULT_OFFER_DAYS,
    OFFER_CALLS_PER_HOUR,
    type AdapterEnv,
    type OfferLine,
} from '../_shared/offerAdapters.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function adapterEnv(): AdapterEnv {
    return {
        visionReader: Boolean(Deno.env.get('OFFER_VISION_KEY')),
        licensedFeed: Boolean(Deno.env.get('LICENSED_OFFERS_KEY')),
    };
}

function addDays(day: string, days: number): string {
    const date = new Date(`${day}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

serve('offer-sources', async (req) => {
    try {
        return await handle(req);
    } catch (err) {
        // Still answer with CORS, or the browser shows only a CORS error
        console.error('offer-sources failed:', err);
        return json(
            {
                error: 'The deals couldn’t be saved. Nothing was changed.',
                detail: err instanceof Error ? err.message : String(err),
            },
            500,
        );
    }
});

async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

    let body: Record<string, unknown>;
    try {
        body = await req.json();
    } catch {
        return json({ error: 'Expected JSON' }, 400);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    // The tidy is the database talking to its own function, with the secret it
    // generated into Vault: there is no session to check, and nobody signed in
    // can reach it (offer_purge_secret() is the service role's alone).
    if (body.action === 'purge') return purge(req, supabaseUrl);

    const authorization = req.headers.get('Authorization') ?? '';
    if (!authorization) return json({ error: 'Not signed in' }, 401);
    const caller = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false },
    });
    let authUserId: string | undefined;
    try {
        const { data: who } = await caller.auth.getUser();
        authUserId = who.user?.id;
    } catch {
        return json({ error: 'Not signed in' }, 401);
    }
    if (!authUserId) return json({ error: 'Not signed in' }, 401);

    const env = adapterEnv();
    if (body.action === 'status') return json(env);
    if (body.action !== 'save') return json({ error: 'Unknown action' }, 400);

    const householdId = typeof body.householdId === 'string' ? body.householdId : '';
    if (!UUID.test(householdId)) return json({ error: 'No household' }, 400);
    // Row-level security answers whether this person belongs here at all
    const { data: household } = await caller.from('households').select('id').eq('id', householdId).maybeSingle();
    if (!household) return json({ error: 'Not your household' }, 403);

    const source = typeof body.source === 'string' ? body.source : '';
    const adapter = ADAPTERS[source];
    // The licensed feed is filled by a job, never by a person
    if (!adapter || adapter.source === 'licensed') return json({ error: 'Unknown source' }, 400);

    const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false },
    });
    // rate_limits counts people, not sign-ins (see function_rate_limits_phase66)
    const { data: me } = await admin.from('people').select('id').eq('user_id', authUserId).maybeSingle();
    if (!me) return json({ error: 'Not signed in' }, 401);
    if (!(await takeRateLimit(admin, me.id, 'offer-sources', OFFER_CALLS_PER_HOUR, 3600))) {
        return json({ error: "You've saved a lot of deals this hour. Try again soon." }, 429);
    }

    // The store: one of the household's own, or a name typed in
    let storeId: string | null = null;
    let retailStoreId: string | null = null;
    let storeLabel: string | null = null;
    if (typeof body.storeId === 'string' && body.storeId) {
        if (!UUID.test(body.storeId)) return json({ error: 'Choose one of your stores.' }, 400);
        const { data: store } = await admin
            .from('stores')
            .select('id, name, retail_store_id')
            .eq('id', body.storeId)
            .eq('household_id', householdId)
            .maybeSingle();
        if (!store) return json({ error: 'That store isn’t one of this household’s.' }, 403);
        storeId = store.id;
        retailStoreId = store.retail_store_id;
        storeLabel = store.name;
    } else if (typeof body.storeName === 'string' && body.storeName.trim()) {
        storeLabel = body.storeName.replace(/\s+/g, ' ').trim().slice(0, 200);
    }
    if (!storeLabel) return json({ error: 'Say which store the deal is at.' }, 400);

    const prepared = adapter.prepare(body, env);
    if (!prepared.ok) return json({ error: prepared.error }, 422);

    const { data: run } = await admin
        .from('offer_source_runs')
        .insert({ source: adapter.source, household_id: householdId })
        .select('id')
        .single();
    const finish = async (found: number, error: string | null) => {
        if (!run) return;
        const { error: runError } = await admin
            .from('offer_source_runs')
            .update({ finished_at: new Date().toISOString(), offers_found: found, error })
            .eq('id', run.id);
        if (runError) console.error('offer-sources could not record its run:', runError.message);
    };

    let uploadId: string | null = null;
    const storagePath =
        typeof body.storagePath === 'string' && body.storagePath ? body.storagePath.trim() : null;
    if (storagePath && !storagePath.startsWith(`${householdId}/`)) {
        return json({ error: 'That photo isn’t in this household’s folder.' }, 403);
    }
    if (adapter.source === 'flyer_upload') {
        const linesRead = typeof body.linesRead === 'number' && Number.isInteger(body.linesRead) ? body.linesRead : 0;
        const first = prepared.lines[0];
        const { data: upload, error: uploadError } = await admin
            .from('flyer_uploads')
            .insert({
                household_id: householdId,
                uploaded_by: me.id,
                store_id: storeId,
                retail_store_id: retailStoreId,
                store_label: storeLabel,
                valid_from: first.startsOn,
                valid_to: first.endsOn,
                reader: 'device',
                storage_path: storagePath,
                lines_read: Math.max(0, Math.min(1000, linesRead || prepared.lines.length + prepared.skipped)),
                offers_saved: prepared.lines.length,
            })
            .select('id')
            .single();
        if (uploadError || !upload) {
            await finish(0, uploadError?.message ?? 'The flyer couldn’t be recorded.');
            return json({ error: 'The flyer couldn’t be saved. Nothing was changed.', detail: uploadError?.message }, 500);
        }
        uploadId = upload.id;
    }

    const today = new Date().toISOString().slice(0, 10);
    const rows = prepared.lines.map((line: OfferLine) => ({
        household_id: householdId,
        source: adapter.source,
        retail_store_id: retailStoreId,
        store_label: storeLabel,
        product_name: line.product,
        price_cents: line.priceCents,
        unit: line.unit,
        starts_on: line.startsOn,
        // A deal with no end date counts as a week's deal, so it leaves the list on its own
        ends_on: line.endsOn ?? addDays(line.startsOn ?? today, DEFAULT_OFFER_DAYS),
        upload_id: uploadId,
        created_by: me.id,
    }));
    const { error: insertError } = await admin.from('offers').insert(rows);
    if (insertError) {
        // An upload with no offers is no use to anyone, and neither is its photo
        if (uploadId) await admin.from('flyer_uploads').delete().eq('id', uploadId);
        if (storagePath) await admin.storage.from('flyer-uploads').remove([storagePath]);
        await finish(0, insertError.message);
        return json({ error: 'The deals couldn’t be saved. Nothing was changed.', detail: insertError.message }, 500);
    }
    await finish(rows.length, null);
    return json({ saved: rows.length, skipped: prepared.skipped, uploadId });
}

/** A constant-time compare, so the header can't be guessed a character at a time. */
function sameSecret(expected: string, offered: string): boolean {
    if (offered.length !== expected.length) return false;
    let difference = 0;
    for (let i = 0; i < expected.length; i += 1) {
        difference |= expected.charCodeAt(i) ^ offered.charCodeAt(i);
    }
    return difference === 0;
}

/**
 * The tidy's second half (flyer_storage_phase84b): a flyer photo whose
 * household retention has run out leaves Storage, and only then does its row
 * leave the database. A file that won't go keeps its row, so tomorrow's run
 * still knows where it is instead of leaving an orphan nothing points at.
 *
 * The database calls this through pg_net with the secret it generated into
 * Vault; no session is involved and nobody signed in can reach it.
 */
async function purge(req: Request, supabaseUrl: string): Promise<Response> {
    const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false },
    });
    const { data: expected } = await admin.rpc('offer_purge_secret');
    const offered = req.headers.get('x-offer-secret') ?? '';
    if (typeof expected !== 'string' || !expected || !sameSecret(expected, offered)) {
        return json({ error: 'Not allowed' }, 403);
    }

    const { data: due, error: dueError } = await admin.rpc('flyer_uploads_to_purge', { limit_input: 200 });
    if (dueError) {
        return json({ error: 'The tidying list couldn’t be read.', detail: dueError.message }, 500);
    }
    const rows = (due ?? []) as { id: string; storage_path: string }[];
    if (rows.length === 0) return json({ purged: 0 });

    const { error: removeError } = await admin.storage
        .from('flyer-uploads')
        .remove(rows.map((row) => row.storage_path));
    if (removeError) {
        // Keep every row: the photos are still there, so the pointers must be too
        return json({ purged: 0, error: removeError.message }, 500);
    }

    const { error: deleteError } = await admin
        .from('flyer_uploads')
        .delete()
        .in('id', rows.map((row) => row.id));
    if (deleteError) return json({ purged: 0, error: deleteError.message }, 500);

    console.log(`offer-sources purged ${rows.length} flyer photo${rows.length === 1 ? '' : 's'}`);
    return json({ purged: rows.length });
}
