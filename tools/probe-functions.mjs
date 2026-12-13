/*
  DEVELOPMENT ONLY. Calls the deployed Edge Functions the way the app does —
  with a real signed-in session — and fails on anything the app couldn't read:

    npm run probe                      # every read-only function
    npm run probe -- --near=37172      # the store lookups for one place
    npm run probe -- --only=store-directory,location-lookup
    npm run probe -- --suggest         # also asks GymFit for a composed week

  It opens the real app in the saved Chrome profile (tools/browser.mjs, so the
  Google sign-in survives), takes the session the app already holds, and asks
  each function from inside the page. Being in the page matters: the browser
  enforces CORS there, so a worker that dies before it can send its headers
  shows up as a failure, which is exactly how store-directory looked broken in
  the app (a bare 500 reaches the page as "No Access-Control-Allow-Origin").

  A pass means the function answered a signed-in call without a 5xx, without a
  CORS-only failure, and with the shape the app expects. It does not replace
  `npm run test:security` (the database's rules) or `npm run check:smoke` (the
  app's own paths).

  Why the read-only actions: they're safe to repeat. Refreshing flyers, running
  a deals look, connecting Google, syncing a calendar or deleting an account
  would change something, so the probe never calls them. It says when an answer
  came from a cache, since a cached answer skips the fresh-look path (and its
  per-person limit).
*/
import { openApp, APP_BASE, householdId as findHouseholdId } from './browser.mjs';

const args = process.argv.slice(2);
const arg = (name) => {
    const hit = args.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3).trim() : '';
};
// A ZIP drawn from a list of well-known places, so the store look takes its
// fresh path instead of answering from store_directory's 30-day cache. --near
// still wins when one particular place is wanted.
const PLACES = [
    '10001', '02108', '19103', '20001', '30303', '33101', '60601', '48226',
    '55401', '63101', '64106', '70112', '73102', '75201', '78701', '80202',
    '84101', '85004', '89101', '90012', '92101', '94102', '97205', '98101',
    '99501', '96813', '43215', '46204', '53202', '45202', '28202', '27601',
    '32801', '32202', '40507', '40202', '59718', '59901', '59801', '82414',
    '82001', '83702', '97401', '04530', '58102', '57701', '59601', '83814',
];
const pickPlace = () => PLACES[Math.floor(Math.random() * PLACES.length)];
const nearGiven = arg('near');
let near = nearGiven || pickPlace();
// A composed week costs the person's one suggestion a day, so it is opt-in
const withSuggest = args.includes('--suggest');
const only = arg('only')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/** Each function's harmless call, what its answer must contain, and how to say what happened. */
const PROBES = [
    {
        name: 'store-directory',
        body: (householdId) => (near ? { householdId, near } : { householdId }),
        // No instance is asked since Dec 11, 2026, so this is the expected answer
        check: (b) =>
            b.reason === 'no_source'
                ? null
                : !Array.isArray(b.places)
                  ? 'no places in the answer'
                  : !Array.isArray(b.credits) || b.credits.length === 0
                    ? 'no source credit in the answer'
                    : null,
        // A stale answer is a kept one served while a source rests: it names the day,
        // so a run that never took the fresh path can't pass for a fresh one
        note: (b) =>
            b.reason === 'no_source'
                ? 'no map instance is asked (both public ones refused the app)'
                : `${b.stale ? 'STALE kept answer' : b.cached ? 'answer kept from the 30-day cache' : 'fresh look'}` +
                  `${b.fetchedAt ? ` (looked up ${String(b.fetchedAt).slice(0, 10)})` : ''}` +
                  ` · ${b.credits.map((c) => c.text).join(', ')}`,
    },
    {
        name: 'location-lookup',
        body: (householdId) => ({ householdId, zip: /^\d{5}$/.test(near) ? near : '37203' }),
        check: (b) => (typeof b.lat === 'number' && typeof b.lon === 'number' ? null : 'no coordinates in the answer'),
        note: (b) => (b.cached ? 'answer kept from the year cache' : 'fresh look'),
    },
    {
        name: 'find-deals',
        body: () => ({ action: 'status' }),
        check: (b) => (typeof b.kroger === 'boolean' ? null : 'no Kroger status in the answer'),
        // Prices are off unless Kroger has agreed in writing (source_decisions_phase87f)
        note: (b) =>
            !b.kroger
                ? 'Kroger keys are missing'
                : b.krogerPrices === false
                  ? 'Kroger keys are set, prices off (its terms)'
                  : 'Kroger keys are set, prices on',
    },
    {
        // Kroger's own branch list, which Our stores shows even when the map is
        // resting. It reads Kroger's locations endpoint and stores nothing.
        name: 'find-deals (locations)',
        fn: 'find-deals',
        body: () => ({ action: 'locations', zip: /^\d{5}$/.test(near) ? near : '37203' }),
        check: (b) => (Array.isArray(b.stores) ? null : 'no stores in the answer'),
        note: (b) => `${b.stores.length} Kroger branch${b.stores.length === 1 ? '' : 'es'}`,
    },
    {
        name: 'flipp-flyers',
        body: (householdId) => ({ action: 'status', householdId }),
        check: (b) => (typeof b.enabled === 'boolean' ? null : 'no flyer status in the answer'),
        note: (b) => (b.enabled ? 'flyers are on' : 'flyers are off'),
    },
    {
        // A search asks USDA and saves nothing; it needs no household
        name: 'nutrition-lookup',
        body: () => ({ action: 'search', query: 'milk' }),
        check: (b) => (Array.isArray(b.results) ? null : 'no food results in the answer'),
        note: (b) => `${b.results.length} USDA match${b.results.length === 1 ? '' : 'es'}`,
    },
    {
        // The food journal's own USDA reader (health_foundation_phase78)
        name: 'health-food',
        body: () => ({ action: 'search', query: 'milk' }),
        check: (b) =>
            Array.isArray(b.results) && b.results.every((r) => typeof r.fdcId === 'number' && r.per100)
                ? null
                : 'no usable food rows in the answer',
        note: (b) => `${b.results.length} food${b.results.length === 1 ? '' : 's'}${b.cached ? ' (kept answer)' : ''}`,
    },
    {
        // One GymFit search: read-only, and a single request of their monthly quota.
        // The composed week (`suggest`) is the opt-in entry below, since it spends
        // the person's one suggestion a day.
        name: 'health-workouts',
        body: () => ({ action: 'search', query: 'squat' }),
        check: (b) =>
            Array.isArray(b.results) && b.results.every((r) => typeof r.id === 'string')
                ? null
                : 'no usable exercises in the answer',
        note: (b) => `${b.results.length} exercise${b.results.length === 1 ? '' : 's'}${b.cached ? ' (kept answer)' : ''}`,
    },
    {
        // A week composed by `_shared/workoutPlan.ts` from GymFit's catalog. It is
        // the one call the app makes that spends a suggestion, so it waits for
        // --suggest rather than running with every probe.
        name: 'health-workouts (suggest)',
        fn: 'health-workouts',
        needsSuggest: true,
        body: () => ({ action: 'suggest', goal: 'build_strength', experience: 'beginner', equipment: [], minutes: 30, daysPerWeek: 2 }),
        check: (b) =>
            Array.isArray(b.plan?.days) &&
            b.plan.days.length >= 1 &&
            b.plan.days.every((day) => Array.isArray(day.items) && day.items.length > 0 && typeof day.name === 'string')
                ? null
                : 'no usable days in the plan',
        note: (b) =>
            `${b.plan.days.length} day${b.plan.days.length === 1 ? '' : 's'}, ` +
            `${b.plan.days.reduce((n, day) => n + day.items.length, 0)} exercises${b.credit?.text ? ', credited' : ''}`,
    },
];

function stop(message) {
    console.error(`\n${message}\n`);
    process.exitCode = 1;
}

const context = await openApp();
let failed = 0;
try {
    const page = context.pages()[0] ?? (await context.newPage());
    console.log(`Probing ${APP_BASE} …`);

    await page.goto(`${APP_BASE}/app`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    // The app forwards a signed-in person to their household
    await page.waitForURL(/\/h\/[0-9a-f-]{36}/i, { timeout: 60_000 }).catch(() => {
        // Not forwarded: findHouseholdId below says the profile isn't signed in
    });
    const householdId = await findHouseholdId(context, page);
    if (!householdId) {
        stop(
            `Not signed in. Open ${APP_BASE} in the saved profile and sign in once;\n` +
                'the probe reuses that session and never asks for a password.',
        );
        throw new Error('not signed in');
    }

    const session = await page.evaluate(() => {
        const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
        if (!key) return { error: 'This browser holds no saved session.' };
        let token = null;
        try {
            token = JSON.parse(localStorage.getItem(key) ?? 'null')?.access_token ?? null;
        } catch {
            token = null;
        }
        if (!token) return { error: 'The saved session has no access token; open the app once to refresh it.' };
        // sb-<project ref>-auth-token
        return { token, url: `https://${key.slice(3, -'-auth-token'.length)}.supabase.co` };
    });
    if (session.error) {
        stop(session.error);
        throw new Error(session.error);
    }

    const chosen = PROBES.filter(
        (p) => (only.length === 0 || only.includes(p.name)) && (!p.needsSuggest || withSuggest),
    );
    if (chosen.length === 0) {
        stop(`No probe matches --only=${only.join(',')}. Known: ${PROBES.map((p) => p.name).join(', ')}.`);
        throw new Error('no probes');
    }

    console.log(
        `Household ${householdId} · near ${near}${nearGiven ? '' : ' (drawn, so the look is fresh)'}\n`,
    );

    for (const probe of chosen) {
        // Run inside the page: the browser applies CORS, as it does for the app
        const ask = (body) => page.evaluate(
            async ({ url, token, name, body }) => {
                try {
                    const response = await fetch(`${url}/functions/v1/${name}`, {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
                        body: JSON.stringify(body),
                    });
                    const text = await response.text();
                    let json = null;
                    try {
                        json = JSON.parse(text);
                    } catch {
                        json = null;
                    }
                    return { status: response.status, json, text: text.slice(0, 400) };
                } catch (err) {
                    // No readable answer: the worker died before its headers, or CORS is missing
                    return { network: err instanceof Error ? err.message : String(err) };
                }
            },
            { url: session.url, token: session.token, name: probe.fn ?? probe.name, body },
        );

        let started = Date.now();
        let answer = await ask(probe.body(householdId));
        let ms = Date.now() - started;
        const placesTried = nearGiven ? [] : [near];
        // A kept answer skips the very path this look is meant to exercise, so a
        // second place is tried once (the person has 15 fresh looks an hour).
        if (probe.name === 'store-directory' && !nearGiven && answer.json?.cached) {
            let next = pickPlace();
            while (next === near) next = pickPlace();
            near = next;
            placesTried.push(near);
            started = Date.now();
            answer = await ask(probe.body(householdId));
            ms = Date.now() - started;
        }

        if (answer.network) {
            failed += 1;
            console.log(
                `✗ ${probe.name} — the browser got no answer (${answer.network}).\n` +
                    '  A bare 500 with no CORS header, or a worker that failed to start, looks like this.',
            );
            continue;
        }
        if (answer.status >= 500) {
            failed += 1;
            const why = answer.json?.detail ?? answer.json?.error ?? answer.text;
            console.log(`✗ ${probe.name} — ${answer.status} (${ms} ms)\n  ${why}`);
            continue;
        }
        if (!answer.json) {
            failed += 1;
            console.log(`✗ ${probe.name} — ${answer.status}, but the answer isn't JSON: ${answer.text}`);
            continue;
        }
        if (answer.json.error) {
            failed += 1;
            console.log(`✗ ${probe.name} — ${answer.status}: ${answer.json.error}`);
            continue;
        }
        const wrong = probe.check(answer.json);
        if (wrong) {
            failed += 1;
            console.log(`✗ ${probe.name} — ${answer.status}, ${wrong}`);
            continue;
        }
        const retried = placesTried.length > 1 ? ` (near ${placesTried[0]} was kept, so near ${near} was tried)` : '';
        console.log(`✓ ${probe.name} — ${answer.status}, ${probe.note(answer.json)}${retried} (${ms} ms)`);
        // Said plainly, since a stale answer is the one case that looks like a fresh
        // look in the log but never reached a map source
        if (answer.json.stale) {
            console.log(
                '  That answer is stale: it was kept from an earlier look and is served while a map source rests,' +
                    ' so the fresh path was not taken (the Our stores tab says which day it was looked up).',
            );
        }
    }
} catch (err) {
    if (process.exitCode !== 1) stop(err instanceof Error ? err.message : String(err));
} finally {
    await context.close().catch(() => {
        // The browser already closed; the run's result is decided above
    });
}

if (failed > 0) {
    console.log(`\n${failed} function probe(s) failed.`);
    process.exitCode = 1;
} else if (process.exitCode !== 1) {
    console.log('\nEvery probed function answered a signed-in call.');
}
