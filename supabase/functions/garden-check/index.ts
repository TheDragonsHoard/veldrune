/*
  garden-check: the garden's daily look (garden_phase39.sql).

  Called by pg_cron every afternoon (run_garden_check(), 20:00 UTC) with the
  x-garden-secret header matching GARDEN_HOOK_SECRET. For each household that
  has set where its garden is:
    - Frost: the National Weather Service forecast (free, no key) for the
      garden's coordinates. A night at or below 34°F, or with frost in the
      forecast, in the next day and a half gets one warning ('garden_frost').
    - Jobs: anything in the crop guide (_shared/gardenGuide.ts) for the
      household's crops whose window opens in the coming week gets one
      reminder, all of them in a single notification ('garden_task').
    - Houseplants (plant_weather_profile_phase54): from the same forecast, a
      hard freeze, the first cool night of autumn and a heat wave, each once
      ('garden_plant'; _shared/plantWeather.ts), for households with growing
      houseplants.
  notify_garden() records what was sent, so nothing repeats.
  Only the garden's coordinates are sent out, to the Weather Service.
  Deployed with --no-verify-jwt; the secret is the check.
*/
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
    addDays,
    cropByKey,
    frostNights,
    TASK_LABELS,
    tasksStartingBetween,
    type Crop,
    type ForecastPeriod,
    type TaskKind,
} from '../_shared/gardenGuide.ts';
import { plantAlerts } from '../_shared/plantWeather.ts';

const USER_AGENT = 'Veldrune/1.0 (household app)';
const TIMEOUT_MS = 10_000;

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function sameSecret(a: string, b: string): boolean {
    const x = new TextEncoder().encode(a);
    const y = new TextEncoder().encode(b);
    let diff = x.length ^ y.length;
    for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
    return diff === 0;
}

async function getJson(url: string): Promise<unknown> {
    const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/geo+json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`);
    return response.json();
}

/** The next few days of the Weather Service forecast for a place. */
async function forecast(lat: number, lon: number): Promise<ForecastPeriod[]> {
    const point = (await getJson(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`)) as {
        properties?: { forecast?: string };
    };
    const url = point.properties?.forecast;
    if (!url) return [];
    const data = (await getJson(url)) as { properties?: { periods?: ForecastPeriod[] } };
    return data.properties?.periods ?? [];
}

function listText(items: string[]): string {
    return items.length <= 2 ? items.join(' and ') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

Deno.serve(async (req) => {
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
    const secret = Deno.env.get('GARDEN_HOOK_SECRET');
    if (!secret || !sameSecret(req.headers.get('x-garden-secret') ?? '', secret)) return json({ error: 'Not allowed' }, 401);

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false },
    });

    const { data: gardens, error } = await admin
        .from('garden_settings')
        .select('household_id, lat, lon, last_frost, first_frost');
    if (error) return json({ error: error.message }, 500);

    const today = new Date().toISOString().slice(0, 10);
    const summary: { frost: number; tasks: number; plants: number; failed?: string }[] = [];

    for (const garden of gardens ?? []) {
        const hid = garden.household_id as string;
        const result = { frost: 0, tasks: 0, plants: 0 } as { frost: number; tasks: number; plants: number; failed?: string };
        try {
            const [{ data: cropRows }, { data: growing }, { data: houseplants }] = await Promise.all([
                admin.from('garden_crops').select('crop_key').eq('household_id', hid),
                admin.from('garden_plantings').select('crop_key').eq('household_id', hid).eq('status', 'growing'),
                admin.from('houseplants').select('nickname, common_name, scientific_name').eq('household_id', hid).eq('status', 'growing').order('created_at'),
            ]);
            const crops = (cropRows ?? []).map((r) => cropByKey(r.crop_key as string)).filter((c): c is Crop => !!c);
            const growingCrops = (growing ?? []).map((r) => cropByKey(r.crop_key as string)).filter((c): c is Crop => !!c);
            const plantNames = (houseplants ?? []).map((p) => (p.nickname ?? p.common_name ?? p.scientific_name) as string);
            // Nothing chosen, nothing planted and no houseplants: nothing to warn about or remind
            if (crops.length === 0 && growingCrops.length === 0 && plantNames.length === 0) {
                summary.push(result);
                continue;
            }
            const periods = garden.lat != null && garden.lon != null ? await forecast(Number(garden.lat), Number(garden.lon)) : [];

            // Houseplants: only the big warnings
            for (const alert of plantNames.length ? plantAlerts(periods, today, plantNames) : []) {
                const sent = await admin.rpc('notify_garden', {
                    household_id_input: hid,
                    kind_input: 'plant',
                    alert_key_input: alert.key,
                    title_input: alert.title,
                    body_input: alert.body,
                });
                result.plants += sent.data ? 1 : 0;
            }

            // Frost in the next day and a half
            if (periods.length && (crops.length || growingCrops.length)) {
                const soon = addDays(today, 1);
                const nights = frostNights(periods).filter((n) => n.date <= soon);
                const tender = [...new Set([...growingCrops, ...crops].filter((c) => c.tender).map((c) => c.name.toLowerCase()))];
                for (const night of nights) {
                    const sent = await admin.rpc('notify_garden', {
                        household_id_input: hid,
                        kind_input: 'frost',
                        alert_key_input: night.date,
                        title_input: `Frost likely ${night.name.toLowerCase()} (${night.low}°F)`,
                        body_input: tender.length ? `Cover or bring in tender plants: ${listText(tender.slice(0, 5))}.` : 'Cover anything tender.',
                    });
                    result.frost += sent.data ? 1 : 0;
                }
            }

            // Jobs opening in the coming week, for the crops the household grows
            if (crops.length && garden.last_frost && garden.first_frost) {
                const frost = { lastSpring: garden.last_frost as string, firstFall: garden.first_frost as string };
                // A perennial already in the ground doesn't need planting again
                const planted = new Set(growingCrops.map((c) => c.key));
                const upcoming = tasksStartingBetween(crops, frost, today, addDays(today, 6)).filter(
                    (t) => !(t.kind === 'plant' && planted.has(t.cropKey)),
                );
                // Each job is announced once, however many days it stays in the coming week
                const keyOf = (task: { cropKey: string; kind: string; from: string }) => `${task.cropKey}:${task.kind}:${task.from}`;
                const { data: told } = await admin.from('garden_alerts').select('alert_key').eq('household_id', hid).eq('kind', 'task');
                const toldKeys = new Set((told ?? []).map((r) => r.alert_key as string));
                const due = upcoming.filter((task) => !toldKeys.has(keyOf(task)));
                if (due.length) {
                    await admin
                        .from('garden_alerts')
                        .upsert(due.map((task) => ({ household_id: hid, kind: 'task', alert_key: keyOf(task) })), { ignoreDuplicates: true });
                    const byKind = new Map<TaskKind, string[]>();
                    for (const t of due) byKind.set(t.kind, [...(byKind.get(t.kind) ?? []), t.cropName]);
                    const body = [...byKind].map(([kind, names]) => `${TASK_LABELS[kind]}: ${listText(names)}`).join(' · ');
                    const sent = await admin.rpc('notify_garden', {
                        household_id_input: hid,
                        kind_input: 'task',
                        alert_key_input: `week:${today}`,
                        title_input: due.length === 1 ? `Garden: ${TASK_LABELS[due[0].kind].toLowerCase()} for ${due[0].cropName.toLowerCase()}` : `Garden this week: ${due.length} jobs`,
                        body_input: body,
                    });
                    result.tasks = sent.data ? due.length : 0;
                }
            }
        } catch (err) {
            result.failed = err instanceof Error ? err.message : 'failed';
        }
        summary.push(result);
    }

    return json({ gardens: summary.length, summary });
});
