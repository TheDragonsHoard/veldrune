// Development only: what would the report-only CSP report?
//
// Serves the sample app (npm run dev:sample), adds the same
// Content-Security-Policy-Report-Only header vercel.json sends to every
// document, and records every violation the browser fires while visiting the
// main pages. Nothing is enforced; this only reads.
//
//   node tools/csp-probe.mjs           # the sample app, started here
//   node tools/csp-probe.mjs --live    # the saved profile against the real
//                                      # project at APP_BASE (default
//                                      # http://localhost:4173), already running
//
// The sample run cannot exercise any outside origin, since the stand-in answers
// inside the page; --live is the one that sees Supabase, Flipp's images and the
// rest. Use it on the production build (`npm run build`, then `npm run preview`)
// so the dev server's inline React preamble doesn't mask the report.
//
// Delete when the CSP is enforced and a real report endpoint exists.

import { chromium } from 'playwright';
import { openApp, APP_BASE, householdId as findHouseholdId } from './browser.mjs';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const live = process.argv.includes('--live');
const BASE = live ? APP_BASE : 'http://localhost:5199';
const CSP =
    "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; " +
    "form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; " +
    "img-src 'self' data: blob: https://f.wishabi.net https://www.kroger.com " +
    'https://images.openfoodfacts.org https://static.openfoodfacts.org https://www.themealdb.com; ' +
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://www.themealdb.com " +
    'https://api.weather.gov https://api.inaturalist.org https://api.gbif.org ' +
    'https://clinicaltables.nlm.nih.gov https://world.openfoodfacts.org ' +
    'https://prices.openfoodfacts.org https://query.wikidata.org https://api.zippopotam.us ' +
    "https://phzmapi.org; worker-src 'self' blob:; child-src 'self' blob:; manifest-src 'self'; " +
    "media-src 'self'";

/** Every violation the page saw, as "directive · blockedURI". */
const COLLECT = () => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (event) => {
        window.__csp.push(`${event.violatedDirective} · ${event.blockedURI || '(inline)'}`);
    });
};

const server = live ? null : spawn('npm run dev:sample', { shell: true, stdio: 'ignore' });
const stop = () => {
    if (!server) return;
    try {
        process.kill(-server.pid);
    } catch {
        server.kill();
    }
};
process.on('exit', stop);

for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
        const answer = await fetch(BASE);
        if (answer.ok) break;
        if (live) throw new Error(`${BASE} answered ${answer.status}`);
    } catch (error) {
        if (live) {
            console.error(`Nothing is serving ${BASE}. Start it first.`);
            throw error;
        }
    }
    await sleep(500);
}

const browser = live ? null : await chromium.launch();
const context = live
    ? await openApp({ serviceWorkers: 'block' })
    : await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
await context.addInitScript(COLLECT);
const page = context.pages()[0] ?? (await context.newPage());

await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    return route.fulfill({
        response,
        headers: { ...response.headers(), 'content-security-policy-report-only': CSP },
    });
});

const seen = new Map();
const record = (where, list) => {
    for (const item of list) {
        seen.set(item, [...(seen.get(item) ?? []), where]);
    }
};

if (live) {
    await page.goto(`${BASE}/app`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    // A signed-in person is forwarded to their household; the live app never goes
    // network-idle, since Realtime holds a socket open.
    await page.waitForURL(/\/h\/[0-9a-f-]{36}/i, { timeout: 60_000 }).catch(() => {});
    await sleep(3000);
} else {
    await page.goto(`${BASE}/app`, { waitUntil: 'networkidle' });
    await sleep(1200);
}
const household = live ? await findHouseholdId(context, page) : null;
const base = live ? `/h/${household}` : new URL(page.url()).pathname.replace(/\/$/, '');
if (live && !household) {
    console.log(
        'The saved profile is not signed in to the app (it lands on /sign-in), so the\n' +
            'signed-in pages cannot be exercised. Checking the public pages instead.\n',
    );
}
const pages = live && !household ? [
    ['sign-in', '/sign-in'],
    ['welcome', '/welcome'],
    ['privacy', '/privacy'],
    ['terms', '/terms'],
] : [
    ['overview', base],
    ['shopping', `${base}/shopping`],
    ['deals', `${base}/shopping?tab=deals`],
    ['weekly ad', `${base}/shopping?tab=ad`],
    ['calendar', `${base}/calendar`],
    ['kitchen', `${base}/kitchen`],
    ['health food', `${base}/health?tab=food`],
    ['houseplants', `${base}/plants`],
    ['garden', `${base}/garden`],
    ['account', '/account'],
    ['privacy', '/privacy'],
];

for (const [name, path] of pages) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
    await sleep(900);
    record(name, await page.evaluate(() => window.__csp ?? []));
}

if (live) {
    await page.goto(`${BASE}/privacy`, { waitUntil: 'networkidle' });
    await sleep(600);
    record('privacy', await page.evaluate(() => window.__csp ?? []));
    console.log('\n(no screenshots on --live)');
} else {
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/privacy`, { waitUntil: 'networkidle' });
await sleep(600);
await page.screenshot({ path: 'tools/sample-data/shots/privacy-phone.png', fullPage: false });
await page.getByRole('heading', { name: /If you connect Google Calendar/i }).scrollIntoViewIfNeeded();
await sleep(400);
await page.screenshot({ path: 'tools/sample-data/shots/privacy-google-phone.png', fullPage: false });
record('privacy (phone)', await page.evaluate(() => window.__csp ?? []));
console.log('\nScreenshots: tools/sample-data/shots/privacy-phone.png, privacy-google-phone.png');
}

console.log(`\nVisited ${pages.length} pages from ${base}\n`);
if (seen.size === 0) {
    console.log('No violations.');
} else {
    for (const [violation, where] of [...seen].sort((a, b) => b[1].length - a[1].length)) {
        console.log(`${violation}\n    on ${[...new Set(where)].join(', ')}`);
    }
}

await (browser ?? context).close();
stop();
