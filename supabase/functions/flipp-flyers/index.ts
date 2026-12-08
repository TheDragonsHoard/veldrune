/*
  flipp-flyers: the household's flyers and sale items, from Flipp
  (flipp_flyers_phase68.sql, Dec 7, 2026).

  Flipp is the aggregator behind most grocery stores' weekly ad pages. Two of
  its own JSON endpoints answer for a ZIP code (checked live for 37203 and
  90210, and for Canadian postal codes): the flyers near that ZIP, and each
  flyer's priced items. The endpoints are undocumented and the data belongs to
  Flipp and the stores, so this function is deliberately narrow:

    - nothing is fetched until a Host turns flyers on (flipp_settings.enabled),
    - only the ZIP code leaves Veldrune, once a day or when someone asks,
    - it keeps the store's own images by URL rather than copying anything,
    - it is polite: a dozen flyers a look, three at a time, an 8-second timeout.

  Actions (POST JSON):
    { action: 'status', householdId }   a member: is it on, and what is here?
    { action: 'set', householdId, enabled, zip? }
                                        the Host: turn flyers on or off
    { action: 'refresh', householdId }  a member: look now (twice an hour)
    { action: 'request', householdId, merchant, note }   a member: ask for a store
                                 Flipp doesn't carry (recorded, and the owner is
                                 emailed once per store when mail is set up)
    { action: 'all' } + x-flipp-secret  the daily job: every household that is
                                        on, when its look is more than 20 hours old
  Deployed with --no-verify-jwt: 'all' checks FLIPP_HOOK_SECRET, and the others
  check the caller's own sign-in below (the settings write checks the Host in
  set_flipp_settings, which runs as the caller).
*/
import { serve } from '../_shared/serve.ts';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { flyersFrom, groceryFlyers, itemsFrom, onePerMerchant, type FlippFlyer, type FlippItem } from '../_shared/flippRead.ts';
import { sameSecret } from '../_shared/secret.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';

const DATA = 'https://flyers-ng.flippback.com/api/flipp/data';
const ITEMS = 'https://flyers-ng.flippback.com/api/flipp/flyers';
const TIMEOUT_MS = 8_000;
/** Flyers asked about in one look, and at once, so Flipp is never hammered. */
const MAX_FLYERS = 20;
const AT_ONCE = 3;
/** How often a household can ask by hand, and how old the daily job lets a look get. */
const MANUAL_PER_HOUR = 2;
const DAILY_MS = 20 * 60 * 60_000;
/** Requests for a store are a few a day; the owner hears about each store once. */
const REQUEST_PER_DAY = 5;
const MAIL_TIMEOUT_MS = 10_000;

interface Settings {
    enabled: boolean;
    zip: string | null;
}

/** Flipp's own session id: sixteen digits, a fresh one for each call. */
function sessionId(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => String(n % 10)).join('');
}

async function getJson(url: string): Promise<unknown> {
    const response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'Veldrune/1.0 (household app)' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Flipp answered ${response.status}`);
    return response.json();
}

/** Runs the tasks a few at a time, keeping the answers in order. */
async function inBatches<T, R>(list: T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
    const out: R[] = [];
    for (let i = 0; i < list.length; i += size) {
        out.push(...(await Promise.all(list.slice(i, i + size).map(run))));
    }
    return out;
}

/**
 * A flyer's rows, ready for the database. Thumbnails and cutouts are Flipp's own
 * URLs, kept as they are: nothing is copied or rehosted.
 */
function flyerRow(flyer: FlippFlyer, items: FlippItem[]) {
    return {
        flyer_id: flyer.id,
        merchant: flyer.merchant,
        merchant_logo: flyer.merchantLogo,
        thumbnail: flyer.thumbnail,
        valid_from: flyer.validFrom,
        valid_to: flyer.validTo,
        item_count: items.length,
    };
}

function itemRow(item: FlippItem) {
    return {
        item_id: item.id,
        flyer_id: item.flyerId,
        name: item.name,
        brand: item.brand,
        price_cents: item.priceCents,
        image_url: item.imageUrl,
        valid_from: item.validFrom,
        valid_to: item.validTo,
    };
}

async function householdSettings(admin: SupabaseClient, householdId: string): Promise<Settings> {
    const { data } = await admin.from('flipp_settings').select('enabled, zip').eq('household_id', householdId).maybeSingle();
    return { enabled: Boolean(data?.enabled), zip: (data?.zip as string | null) ?? null };
}

/** The ZIP to ask about: the one the Host set, or the garden's. */
async function zipFor(admin: SupabaseClient, householdId: string, settings: Settings): Promise<string | null> {
    if (settings.zip) return settings.zip;
    const { data } = await admin.from('garden_settings').select('zip').eq('household_id', householdId).maybeSingle();
    return (data?.zip as string | null) ?? null;
}

interface LookResult {
    flyers: number;
    items: number;
    skipped?: boolean;
    error?: string | null;
}

/**
 * One look for one household: every grocery flyer near its ZIP, one per store,
 * and their priced items. Replaces the household's rows in one transaction, so a
 * failure keeps the last good set.
 *
 * Every store is saved, not just the ones the household already lists: the tab's
 * "Stores to show" picker offers what Flipp has, so narrowing here to a
 * household's handful of store rows (often only Kroger, from the ad) would hide
 * every other chain from the picker.
 */
async function look(admin: SupabaseClient, householdId: string): Promise<LookResult> {
    const settings = await householdSettings(admin, householdId);
    if (!settings.enabled) return { flyers: 0, items: 0, skipped: true };

    const zip = await zipFor(admin, householdId, settings);
    if (!zip) {
        await admin.from('deal_runs').upsert({
            household_id: householdId,
            flipp_error: 'Add a ZIP code in Garden, then try again.',
        });
        return { flyers: 0, items: 0, error: 'Add a ZIP code in Garden, then try again.' };
    }

    let near: FlippFlyer[];
    try {
        const answer = await getJson(`${DATA}?locale=en&postal_code=${encodeURIComponent(zip)}&sid=${sessionId()}`);
        near = groceryFlyers(flyersFrom(answer));
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Flipp did not answer.';
        await admin.from('deal_runs').upsert({ household_id: householdId, flipp_error: message.slice(0, 300) });
        return { flyers: 0, items: 0, error: message };
    }

    // The ones on sale now first, then whatever else came back
    const now = Date.now();
    const live = (flyer: FlippFlyer) => !flyer.validTo || new Date(flyer.validTo).getTime() >= now;
    const chosen = [...near.filter(live), ...near.filter((f) => !live(f))].slice(0, MAX_FLYERS);

    let failed = 0;
    const looked = await inBatches(chosen, AT_ONCE, async (flyer) => {
        try {
            const answer = await getJson(`${ITEMS}/${flyer.id}/flyer_items?locale=en&sid=${sessionId()}`);
            return { flyer, items: itemsFrom(answer, flyer.id) };
        } catch {
            failed += 1;
            return { flyer, items: [] as FlippItem[] };
        }
    });

    const withItems = onePerMerchant(looked.filter((entry) => entry.items.length > 0));
    const error = failed ? `${failed} of ${chosen.length} flyers didn't answer.` : null;

    if (withItems.length === 0) {
        await admin.from('deal_runs').upsert({ household_id: householdId, flipp_error: error ?? 'No flyers near that ZIP.' });
        return { flyers: 0, items: 0, error: error ?? 'No flyers near that ZIP.' };
    }

    const { data: replaced, error: replaceError } = await admin.rpc('replace_household_flipp', {
        household_id_input: householdId,
        flyers_input: withItems.map((entry) => flyerRow(entry.flyer, entry.items)),
        items_input: withItems.flatMap((entry) => entry.items.map(itemRow)),
    });
    if (replaceError) {
        await admin.from('deal_runs').upsert({ household_id: householdId, flipp_error: replaceError.message.slice(0, 300) });
        return { flyers: 0, items: 0, error: replaceError.message };
    }

    const flyers = Number((replaced as { flyers?: number } | null)?.flyers ?? withItems.length);
    const items = Number((replaced as { items?: number } | null)?.items ?? withItems.flatMap((e) => e.items).length);
    await admin.from('deal_runs').upsert({
        household_id: householdId,
        flipp_run_at: new Date().toISOString(),
        flipp_flyers: flyers,
        flipp_items: items,
        flipp_error: error,
    });
    return { flyers, items, error };
}

// ---------- Telling the owner ----------

/**
 * Emails the owner that a household asked for a store Flipp doesn't carry.
 *
 * Resend (free, 3,000 a month) needs RESEND_API_KEY; OWNER_EMAIL says who is
 * told, and RESEND_FROM overrides the sender once a domain is verified (until
 * then onboarding@resend.dev only reaches the account's own address). Without
 * the first two the request is still recorded and the tab still shows it, so
 * the feature works with nothing set: the answer says emailed:false.
 */
async function tellOwner(householdName: string, merchant: string, note: string): Promise<boolean> {
    const key = Deno.env.get('RESEND_API_KEY');
    const to = Deno.env.get('OWNER_EMAIL');
    if (!key || !to) return false;

    const text = [
        `${householdName} asked for a store Flipp doesn't carry.`,
        '',
        `Store: ${merchant}`,
        note ? `Note: ${note}` : '',
        '',
        'It stays on their Weekly ad tab as "Asked for". Nothing else was sent.',
    ]
        .filter((line, index, all) => line !== '' || all[index - 1] !== '')
        .join('\n');

    try {
        const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                from: Deno.env.get('RESEND_FROM') ?? 'Veldrune <onboarding@resend.dev>',
                to: [to],
                subject: `Veldrune: ${householdName} asked for ${merchant}`,
                text,
            }),
            signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),
        });
        return response.ok;
    } catch {
        return false;
    }
}

// ---------- Requests ----------

serve('flipp-flyers', async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

    let body: { action?: string; householdId?: unknown; enabled?: unknown; zip?: unknown; merchant?: unknown; note?: unknown };
    try {
        body = await req.json();
    } catch {
        return json({ error: 'Bad request' }, 400);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

    // The daily job: every household with flyers on, once its look is old enough
    if (body.action === 'all') {
        const secret = Deno.env.get('FLIPP_HOOK_SECRET');
        if (!secret || !sameSecret(req.headers.get('x-flipp-secret') ?? '', secret)) return json({ error: 'Not allowed' }, 401);

        const { data: on } = await admin.from('flipp_settings').select('household_id').eq('enabled', true);
        const { data: runs } = await admin.from('deal_runs').select('household_id, flipp_run_at');
        const age = new Map((runs ?? []).map((r) => [r.household_id as string, r.flipp_run_at ? new Date(r.flipp_run_at as string).getTime() : 0]));

        const summary = [];
        for (const { household_id: id } of on ?? []) {
            if (Date.now() - (age.get(id) ?? 0) < DAILY_MS) continue;
            try {
                summary.push(await look(admin, id));
            } catch (err) {
                summary.push({ flyers: 0, items: 0, error: err instanceof Error ? err.message : 'failed' });
            }
        }
        return json({ looked: summary.length, summary });
    }

    // Everything else is the app, signed in
    const power = req.headers.get('Authorization') ?? '';
    if (!power) return json({ error: 'Not signed in' }, 401);
    const caller = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
        global: { headers: { Authorization: power } },
        auth: { persistSession: false },
    });
    const { data: who } = await caller.auth.getUser();
    const authUserId = who.user?.id;
    if (!authUserId) return json({ error: 'Not signed in' }, 401);

    const householdId = typeof body.householdId === 'string' ? body.householdId : '';
    if (!/^[0-9a-f-]{36}$/i.test(householdId)) return json({ error: 'No household' }, 400);

    // Row-level security answers whether this person belongs here at all
    const { data: household } = await caller.from('households').select('id, name').eq('id', householdId).maybeSingle();
    if (!household) return json({ error: 'Not your household' }, 403);

    // rate_limits counts people, not sign-ins: people.id is reached through
    // people.user_id, so the auth user id can't be passed (it breaks the key)
    const { data: me } = await admin.from('people').select('id').eq('user_id', authUserId).maybeSingle();
    if (!me) return json({ error: 'Not signed in' }, 401);
    const personId = me.id;

    if (body.action === 'set') {
        // Runs as the caller, so set_flipp_settings' Host check is the database's
        const { error } = await caller.rpc('set_flipp_settings', {
            household_id_input: householdId,
            enabled_input: Boolean(body.enabled),
            zip_input: typeof body.zip === 'string' ? body.zip.trim() : '',
        });
        if (error) return json({ error: error.message }, 400);
        const settings = await householdSettings(admin, householdId);
        if (!settings.enabled) {
            await admin.from('deal_runs').upsert({ household_id: householdId, flipp_run_at: null, flipp_flyers: 0, flipp_items: 0, flipp_error: null });
            return json({ enabled: false, flyers: 0, items: 0 });
        }
        return json({ enabled: true, ...(await look(admin, householdId)) });
    }

    if (body.action === 'status') {
        const settings = await householdSettings(admin, householdId);
        const zip = await zipFor(admin, householdId, settings);
        const { data: run } = await admin
            .from('deal_runs')
            .select('flipp_run_at, flipp_flyers, flipp_items, flipp_error')
            .eq('household_id', householdId)
            .maybeSingle();
        return json({
            enabled: settings.enabled,
            zip,
            runAt: run?.flipp_run_at ?? null,
            flyers: run?.flipp_flyers ?? 0,
            items: run?.flipp_items ?? 0,
            error: run?.flipp_error ?? null,
        });
    }

    if (body.action === 'refresh') {
        const allowed = await takeRateLimit(admin, personId, 'flipp-refresh', MANUAL_PER_HOUR, 3600);
        if (!allowed) return json({ error: 'That is twice this hour. Try again a little later.' }, 429);
        try {
            return json(await look(admin, householdId));
        } catch (err) {
            return json({ error: err instanceof Error ? err.message : 'The flyers could not be fetched.' }, 500);
        }
    }

    // Asking for a store Flipp doesn't carry (flipp_stores_anyone_phase70)
    if (body.action === 'request') {
        const merchant = typeof body.merchant === 'string' ? body.merchant.trim().slice(0, 80) : '';
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
        if (merchant.length < 2) return json({ error: 'Name the store' }, 400);

        const allowed = await takeRateLimit(admin, personId, 'flipp-request', REQUEST_PER_DAY, 86_400);
        if (!allowed) return json({ error: 'That is a few stores today. Try again tomorrow.' }, 429);

        // Only the first ask for a store tells the owner; the rest just record
        const { data: already } = await admin
            .from('flipp_store_requests')
            .select('id')
            .eq('household_id', householdId)
            .ilike('merchant', merchant)
            .maybeSingle();

        // Runs as the caller, so request_flipp_store() checks the membership itself
        const { error } = await caller.rpc('request_flipp_store', {
            household_id_input: householdId,
            merchant_input: merchant,
            note_input: note,
        });
        if (error) return json({ error: error.message }, 400);
        if (already) return json({ requested: true, emailed: false, again: true });

        const emailed = await tellOwner((household as { name?: string }).name ?? 'A household', merchant, note);
        return json({ requested: true, emailed });
    }

    return json({ error: 'Unknown action' }, 400);
});
