/*
  health-food: USDA FoodData Central for the food journal
  (health_foundation_phase78.sql, Dec 8, 2026).

  The Food section searches USDA, picks a portion and logs it. The browser
  never calls USDA: this function holds the key (the USDA_API_KEY secret; the
  shared DEMO_KEY only as a last resort) and answers with the 15 values the
  journal stores, plus the portions a label gives.

  FDC data are public domain (CC0 1.0). USDA asks to be credited, which the
  Food section and the Privacy page do.

  Rate limits: USDA allows 1,000 requests an hour **per IP**, and every
  Veldrune household shares this function's egress IP, so answers are cached
  and a person is limited too.

  Key: USDA_API_KEY. Without it, DEMO_KEY (30 an hour) is used, which is
  enough to see the journal work and not much more.

  POST JSON, signed in:
    { action: 'search', query }   up to 25 foods, values per 100 g
    { action: 'detail', fdcId }   one food with its portions
*/
import { serve } from '../_shared/serve.ts';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';
import {
    DATA_TYPES,
    readFoodDetail,
    readSearchRow,
    searchTerms,
    type FdcFood,
} from '../_shared/fdcFood.ts';

const FDC = 'https://api.nal.usda.gov/fdc/v1';
const USER_AGENT = 'Veldrune/1.0 (household app; food journal)';
const TIMEOUT_MS = 8_000;
const PAGE_SIZE = 25;
/** Fresh searches per person per hour. Cached answers don't count. */
const LOOKS_PER_HOUR = 240;
/** A search answer is reused for an hour; a food itself for a day (CC0 allows it). */
const SEARCH_TTL_MS = 60 * 60_000;
const DETAIL_TTL_MS = 24 * 60 * 60_000;

function apiKey(): string {
    return Deno.env.get('USDA_API_KEY') || 'DEMO_KEY';
}

async function fdc<T>(path: string, init: RequestInit = {}): Promise<T> {
    const sep = path.includes('?') ? '&' : '?';
    let response: Response;
    try {
        response = await fetch(`${FDC}${path}${sep}api_key=${encodeURIComponent(apiKey())}`, {
            ...init,
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...(init.headers ?? {}) },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    } catch {
        throw new Error("USDA isn't answering right now. You can still add a food by hand.");
    }
    if (response.status === 429) {
        throw new Error('USDA is busy right now. You can still add a food by hand.');
    }
    if (response.status === 404) throw new Error('USDA has no food with that number.');
    if (!response.ok) throw new Error(`USDA answered ${response.status}. Try again in a moment.`);
    return (await response.json()) as T;
}

/** A cached answer inside its window, or null. A cache that can't be read is no reason to fail. */
async function cached<T>(db: SupabaseClient, key: string, ttlMs: number): Promise<T | null> {
    const { data, error } = await db
        .from('food_search_cache')
        .select('body, fetched_at')
        .eq('cache_key', key)
        .maybeSingle();
    if (error || !data) return null;
    if (Date.now() - Date.parse(data.fetched_at) > ttlMs) return null;
    return data.body as T;
}

async function keep(db: SupabaseClient, key: string, body: unknown): Promise<void> {
    const { error } = await db
        .from('food_search_cache')
        .upsert({ cache_key: key, body, fetched_at: new Date().toISOString() });
    if (error) console.error('health-food could not keep its answer:', error.message);
}

serve('health-food', async (req) => {
    try {
        return await handle(req);
    } catch (err) {
        // Still answers with CORS headers, and says what went wrong
        return json(
            { error: err instanceof Error ? err.message : 'The food list could not be checked.' },
            502,
        );
    }
});

async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);

    const url = Deno.env.get('SUPABASE_URL')!;
    const authorization = req.headers.get('Authorization') ?? '';
    if (!authorization) return json({ error: 'Please sign in.' }, 401);

    const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
        auth: { persistSession: false },
        global: { headers: { Authorization: authorization } },
    });
    const { data: userData } = await asCaller.auth.getUser();
    const authUserId = userData.user?.id;
    if (!authUserId) return json({ error: 'Please sign in.' }, 401);

    let body: { action?: string; query?: unknown; fdcId?: unknown };
    try {
        body = await req.json();
    } catch {
        return json({ error: 'Send JSON.' }, 400);
    }

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false },
    });

    // rate_limits counts people, not sign-ins: map the sign-in to people.id
    const { data: me } = await admin.from('people').select('id').eq('user_id', authUserId).maybeSingle();
    if (!me) return json({ error: 'Please sign in.' }, 401);

    if (body.action === 'search') {
        const query = searchTerms(String(body.query ?? ''));
        if (query.length < 2) return json({ error: 'Type at least two letters.' }, 400);

        const key = `search:${query.toLowerCase()}`;
        const hit = await cached<{ results: unknown[] }>(admin, key, SEARCH_TTL_MS);
        if (hit) return json({ ...hit, cached: true });

        const allowed = await takeRateLimit(admin, me.id, 'health-food', LOOKS_PER_HOUR, 3600);
        if (!allowed) {
            return json({ error: "You've looked up a lot of foods this hour. Try again soon." }, 429);
        }

        const answer = await fdc<{ foods?: FdcFood[] }>('/foods/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query, dataType: DATA_TYPES, pageSize: PAGE_SIZE, pageNumber: 1 }),
        });
        const results = (answer.foods ?? []).slice(0, PAGE_SIZE).map(readSearchRow);
        await keep(admin, key, { results });
        return json({ results, cached: false });
    }

    if (body.action === 'detail') {
        const fdcId = Number(body.fdcId);
        if (!Number.isInteger(fdcId) || fdcId <= 0) return json({ error: 'Which food?' }, 400);

        const key = `food:${fdcId}`;
        const hit = await cached<{ food: unknown }>(admin, key, DETAIL_TTL_MS);
        if (hit) return json({ ...hit, cached: true });

        const allowed = await takeRateLimit(admin, me.id, 'health-food', LOOKS_PER_HOUR, 3600);
        if (!allowed) {
            return json({ error: "You've looked up a lot of foods this hour. Try again soon." }, 429);
        }

        const food = await fdc<FdcFood>(`/food/${fdcId}?format=full`);
        const detail = readFoodDetail(food);
        await keep(admin, key, { food: detail });
        return json({ food: detail, cached: false });
    }

    return json({ error: 'Unknown action.' }, 400);
}
