/*
  health-workouts: GymFit's exercise catalog, and the week Veldrune builds from
  it (health_foundation_phase78.sql, Dec 8, 2026).

  GymFit has no routine endpoint, so `suggest` asks it for exercises by muscle
  group, then hands them to _shared/workoutPlan.ts, which owns the split, the
  sets, the reps and the rests. A person's saved routine keeps only exercise
  ids and names, which is what GymFit's terms allow; instructions and the
  muscle heatmap are fetched when someone opens an exercise.

  Their terms also cap a technical cache at one hour, so every answer is kept
  in gymfit_cache and anything older than CACHE_SECONDS is ignored.

  Key: GYMFIT_API_KEY. Their free plan is 1,000 requests a month, so a
  suggestion is limited to one a person a day and cached answers are free.

  POST JSON, signed in:
    { action: 'suggest', goal, experience, equipment, minutes, daysPerWeek, dietNotes }
    { action: 'search', query, bodyPart, limit }
    { action: 'detail', exerciseId }
    { action: 'alternatives', exerciseId }
*/
import { serve } from '../_shared/serve.ts';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { takeRateLimit } from '../_shared/rateLimit.ts';
import {
    CACHE_SECONDS,
    GymfitError,
    gymfitGet,
    muscleNames,
    toCandidate,
    type Candidate,
    type GymfitExercise,
    type GymfitSearch,
} from '../_shared/gymfit.ts';
import {
    EXPERIENCES,
    GOAL_KINDS,
    focusesForDays,
    planWeek,
    type Experience,
    type Focus,
    type GoalKind,
} from '../_shared/workoutPlan.ts';

/** Fresh looks per person per hour. Cached answers don't count. */
const LOOKS_PER_HOUR = 90;

/** The query each focus is asked for. GymFit's body parts match its own filters. */
const FOCUS_QUERY: Record<Focus, Record<string, string>> = {
    legs: { bodyPart: 'Legs' },
    chest: { bodyPart: 'Chest' },
    back: { bodyPart: 'Back' },
    shoulders: { bodyPart: 'Shoulders' },
    arms: { bodyPart: 'Arms' },
    core: { bodyPart: 'Core' },
    cardio: { purpose: 'Cardio' },
    mobility: { purpose: 'Mobility' },
    full_body: { type: 'Compound' },
};

async function cached<T>(db: SupabaseClient, key: string, ttlMs: number): Promise<T | null> {
    const { data, error } = await db
        .from('gymfit_cache')
        .select('body, fetched_at')
        .eq('cache_key', key)
        .maybeSingle();
    if (error || !data) return null;
    if (Date.now() - Date.parse(data.fetched_at) > ttlMs) return null;
    return data.body as T;
}

async function keep(db: SupabaseClient, key: string, body: unknown): Promise<void> {
    const { error } = await db
        .from('gymfit_cache')
        .upsert({ cache_key: key, body, fetched_at: new Date().toISOString() });
    if (error) console.error('health-workouts could not keep its answer:', error.message);
}

/** One search, from the cache when it is fresh (their one-hour limit). */
async function searchCached(
    db: SupabaseClient,
    params: Record<string, string>,
): Promise<{ results: Candidate[]; cached: boolean }> {
    const key = `search:${Object.keys(params)
        .sort()
        .map((k) => `${k}=${params[k]}`)
        .join('&')}`;
    const hit = await cached<{ results: Candidate[] }>(db, key, CACHE_SECONDS * 1000);
    if (hit) return { ...hit, cached: true };

    const answer = await gymfitGet<GymfitSearch>('/v2/exercises/search', params);
    const results = (answer.results ?? [])
        .map(toCandidate)
        .filter((c): c is Candidate => c !== null);
    await keep(db, key, { results });
    return { results, cached: false };
}

serve('health-workouts', async (req) => {
    try {
        return await handle(req);
    } catch (err) {
        if (err instanceof GymfitError) {
            // Their words are already written for a person; 429 stays 429
            return json({ error: err.message, kind: err.kind }, err.kind === 'busy' || err.kind === 'quota' ? 429 : 502);
        }
        return json(
            { error: err instanceof Error ? err.message : 'The exercise library could not be checked.' },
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

    let body: Record<string, unknown>;
    try {
        body = await req.json();
    } catch {
        return json({ error: 'Send JSON.' }, 400);
    }

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false },
    });
    const { data: me } = await admin.from('people').select('id').eq('user_id', authUserId).maybeSingle();
    if (!me) return json({ error: 'Please sign in.' }, 401);

    const action = String(body.action ?? '');

    // ---------- One exercise, as the routine's Form button asks ----------
    if (action === 'detail' || action === 'alternatives') {
        const exerciseId = String(body.exerciseId ?? '').trim();
        if (!exerciseId) return json({ error: 'Which exercise?' }, 400);
        const key = `${action}:${exerciseId}`;
        const hit = await cached<{ exercise?: unknown; alternatives?: unknown[] }>(admin, key, CACHE_SECONDS * 1000);
        if (hit) return json({ ...hit, cached: true });

        const allowed = await takeRateLimit(admin, me.id, 'health-workouts', LOOKS_PER_HOUR, 3600);
        if (!allowed) return json({ error: "You've looked up a lot of exercises this hour. Try again soon." }, 429);

        if (action === 'detail') {
            const exercise = await gymfitGet<GymfitExercise>(`/v2/exercises/${encodeURIComponent(exerciseId)}`);
            const clean = {
                exerciseId: exercise.id,
                slug: exercise.slug ?? null,
                name: String(exercise.name ?? '').slice(0, 120),
                difficulty: exercise.difficulty ?? null,
                instructions: (exercise.instructions ?? [])
                    .slice(0, 20)
                    .map((step, index) => ({ order: step.order ?? index + 1, description: String(step.description ?? '').slice(0, 1000) })),
                targetMuscles: muscleNames(exercise.targetMuscles),
                secondaryMuscles: muscleNames(exercise.secondaryMuscles),
                tips: (exercise.tips ?? []).map((t) => String(t).slice(0, 500)).slice(0, 8),
            };
            await keep(admin, key, { exercise: clean });
            return json({ exercise: clean, cached: false });
        }

        const found = await gymfitGet<GymfitSearch>(`/v2/exercises/${encodeURIComponent(exerciseId)}/alternatives`, {
            limit: 6,
        });
        const alternatives = (found.results ?? []).map(toCandidate).filter(Boolean);
        await keep(admin, key, { alternatives });
        return json({ alternatives, cached: false });
    }

    // ---------- A plain search, for the exercise picker ----------
    if (action === 'search') {
        const allowed = await takeRateLimit(admin, me.id, 'health-workouts', LOOKS_PER_HOUR, 3600);
        if (!allowed) return json({ error: "You've looked up a lot of exercises this hour. Try again soon." }, 429);
        const params: Record<string, string> = {
            query: String(body.query ?? '').trim().slice(0, 80),
            limit: '20',
        };
        if (body.bodyPart) params.bodyPart = String(body.bodyPart);
        const answer = await searchCached(admin, params);
        return json(answer);
    }

    // ---------- The week, built from their catalog ----------
    if (action === 'suggest') {
        const goal = (GOAL_KINDS as readonly string[]).includes(String(body.goal)) ? (body.goal as GoalKind) : 'stay_active';
        const experience = (EXPERIENCES as readonly string[]).includes(String(body.experience))
            ? (body.experience as Experience)
            : 'beginner';
        const equipment = Array.isArray(body.equipment)
            ? body.equipment.map((e) => String(e).slice(0, 40)).slice(0, 12)
            : [];
        const minutes = Number(body.minutes) || 45;
        const daysPerWeek = Number(body.daysPerWeek) || 3;
        const dietNotes = Array.isArray(body.dietNotes)
            ? body.dietNotes.map((n) => String(n).slice(0, 200)).slice(0, 3)
            : [];

        const looks = await takeRateLimit(admin, me.id, 'health-workouts', LOOKS_PER_HOUR, 3600);
        if (!looks) return json({ error: "You've looked up a lot of exercises this hour. Try again soon." }, 429);

        // One suggestion a day keeps the free plan's 1,000 a month within reach
        const firstToday = await takeRateLimit(admin, me.id, 'health-workouts-suggest', 1, 86_400);
        if (!firstToday) {
            return json(
                {
                    error: "That's today's suggested week. You can ask again tomorrow, or change a saved routine in the meantime.",
                    kind: 'daily',
                },
                429,
            );
        }

        const focuses = focusesForDays(daysPerWeek, goal);
        const pools: Partial<Record<Focus, Candidate[]>> = {};
        for (const focus of focuses) {
            const answer = await searchCached(admin, {
                ...FOCUS_QUERY[focus],
                limit: '12',
            });
            pools[focus] = answer.results;
        }

        const plan = planWeek(
            { goal, experience, equipment, minutes, daysPerWeek, dietNotes },
            pools,
        );

        return json({
            plan,
            input: { goal, experience, equipment, minutes, daysPerWeek },
            // Free-plan credit, required by GymFit's terms where others can see it
            credit: {
                text: 'Exercise data by GymFit (gymfit-api.com)',
                href: 'https://gymfit-api.com',
            },
        });
    }

    return json({ error: 'Unknown action.' }, 400);
}
