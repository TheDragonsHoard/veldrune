/*
  nutrition-lookup: finds ingredients on USDA FoodData Central for nutrition
  on recipes (nutrition_phase43.sql).

  The app counts most ingredients from its own built-in table. For the rest
  this function searches FoodData Central (free; Foundation and SR Legacy
  foods, which have cup and piece weights) and saves the match in
  nutrition_matches for the whole household, as the signed-in person, so the
  table's row-level security is the real check. Only the ingredient's name
  goes out.

  Key: the secret USDA_API_KEY (a free api.data.gov key). Without it the
  shared DEMO_KEY is used, which allows only a few lookups an hour.

  Actions (POST JSON, signed in):
    { action: 'match', householdId, names }         find and save the best match for up to
                                                    12 names; ones with none are saved as
                                                    "no match" so they aren't searched again
    { action: 'search', query }                     up to 10 results to choose from
    { action: 'choose', householdId, name, fdcId }  save that food for the name;
                                                    fdcId null means "don't count it"
*/
import { serve } from '../_shared/serve.ts';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { bestFdcMatch, fdcGrams, fdcNutrition, nameKey, usdaQuery, type FdcFood } from '../_shared/nutritionMath.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';

const FDC = 'https://api.nal.usda.gov/fdc/v1';
const USER_AGENT = 'Veldrune/1.0 (household app)';
const TIMEOUT_MS = 8_000;
const MAX_NAMES = 12;
const DATA_TYPES = ['Foundation', 'SR Legacy'];

function apiKey(): string {
    return Deno.env.get('USDA_API_KEY') || 'DEMO_KEY';
}

async function fdc(path: string, init: RequestInit = {}): Promise<unknown> {
    const sep = path.includes('?') ? '&' : '?';
    const response = await fetch(`${FDC}${path}${sep}api_key=${encodeURIComponent(apiKey())}`, {
        ...init,
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 429) throw new Error('USDA is busy (too many lookups this hour). Try again later.');
    if (!response.ok) throw new Error(`USDA answered ${response.status}`);
    return response.json();
}

async function search(query: string): Promise<FdcFood[]> {
    const q = usdaQuery(query) || nameKey(query);
    if (!q) return [];
    const body = (await fdc('/foods/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, dataType: DATA_TYPES, pageSize: 10 }),
    })) as { foods?: FdcFood[] };
    return body.foods ?? [];
}

async function details(fdcId: number): Promise<FdcFood> {
    return (await fdc(`/food/${fdcId}`)) as FdcFood;
}

interface SavedMatch {
    name_key: string;
    fdc_id: number | null;
    description: string | null;
    per100: Record<string, number> | null;
    grams: Record<string, number>;
}

/** Rounded so rows stay small; values are per 100 g. */
function rounded(values: Record<string, number | undefined>): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(values)) if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[k] = Math.round(v * 100) / 100;
    return out;
}

async function save(db: SupabaseClient, householdId: string, personId: string, name: string, food: FdcFood | null): Promise<SavedMatch> {
    const row: SavedMatch = {
        name_key: nameKey(name).slice(0, 200),
        fdc_id: food ? food.fdcId : null,
        description: food ? food.description.slice(0, 300) : null,
        per100: food ? rounded(fdcNutrition(food)) : null,
        grams: food ? rounded(fdcGrams(food)) : {},
    };
    const { error } = await db
        .from('nutrition_matches')
        .upsert({ household_id: householdId, chosen_by: personId, ...row }, { onConflict: 'household_id,name_key' });
    if (error) throw new Error(error.message);
    return row;
}

serve('nutrition-lookup', async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);

    const url = Deno.env.get('SUPABASE_URL')!;
    const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
        auth: { persistSession: false },
        global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data: userData } = await asCaller.auth.getUser();
    if (!userData.user) return json({ error: 'Please sign in.' }, 401);

    let body: { action?: string; householdId?: string; names?: unknown; name?: string; query?: string; fdcId?: number | null };
    try {
        body = await req.json();
    } catch {
        return json({ error: 'Send JSON.' }, 400);
    }

    const { data: person } = await admin.from('people').select('id').eq('user_id', userData.user.id).maybeSingle();
    if (!person?.id) return json({ error: 'Please sign in.' }, 401);
    const personId = String(person.id);
    const consumeLookup = () => takeRateLimit(admin, personId, 'nutrition-lookup', 120, 3600);
    const RATE_MESSAGE = "You've looked up nutrition a lot this hour. Try again soon.";

    try {
        if (body.action === 'search') {
            if (!(await consumeLookup())) return json({ error: RATE_MESSAGE }, 429);
            const query = String(body.query ?? '').slice(0, 100);
            const foods = await search(query);
            return json({
                results: foods.map((f) => ({ fdcId: f.fdcId, description: f.description, dataType: f.dataType ?? null, per100: rounded(fdcNutrition(f)) })),
            });
        }

        // The rest save for a household: check the caller belongs to it before using USDA
        const householdId = String(body.householdId ?? '');
        const { data: household } = await asCaller.from('households').select('id').eq('id', householdId).maybeSingle();
        if (!household) return json({ error: "You're not in that household." }, 403);

        if (body.action === 'choose') {
            const name = String(body.name ?? '').trim();
            if (!name) return json({ error: 'Which ingredient?' }, 400);
            let food: FdcFood | null = null;
            if (typeof body.fdcId === 'number') {
                if (!(await consumeLookup())) return json({ error: RATE_MESSAGE }, 429);
                food = await details(body.fdcId);
            }
            return json({ match: await save(asCaller, householdId, personId, name, food) });
        }

        if (body.action === 'match') {
            const names = Array.isArray(body.names) ? [...new Set(body.names.map((n) => String(n).trim()).filter(Boolean))].slice(0, MAX_NAMES) : [];
            const matches: SavedMatch[] = [];
            const failed: string[] = [];
            for (let index = 0; index < names.length; index++) {
                const name = names[index];
                if (!(await consumeLookup())) {
                    failed.push(name, ...names.slice(index + 1));
                    return json({ matches, failed, error: RATE_MESSAGE });
                }
                try {
                    const best = bestFdcMatch(name, await search(name));
                    // Search results lack portions, so fetch the food itself for cup and piece weights
                    matches.push(await save(asCaller, householdId, personId, name, best ? await details(best.fdcId) : null));
                } catch (err) {
                    failed.push(name);
                    // Rate limits stop the rest; other errors skip one name
                    if (err instanceof Error && err.message.startsWith('USDA is busy')) {
                        return json({ matches, failed: [...failed, ...names.slice(index + 1)], error: err.message });
                    }
                }
            }
            return json({ matches, failed });
        }

        return json({ error: 'Unknown action.' }, 400);
    } catch (err) {
        return json({ error: err instanceof Error ? err.message : String(err) }, 502);
    }
});
