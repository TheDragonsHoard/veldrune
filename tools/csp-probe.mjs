// Development only: what would the report-only CSP report?
//
// Serves the sample app (npm run dev:sample), adds the Content-Security-Policy
// from vercel.json to every document, and records every violation the browser
// fires while visiting the main pages. The dev sample server gets it as
// Content-Security-Policy-Report-Only, because enforcing it there blocks Vite's
// inline React preamble and leaves every page blank; --live sends the header
// vercel.json carries (enforcing), so it tells you what the browser would block
// (a blocked image simply never appears, which is why the image origins below
// are checked against img-src rather than trusted to the violation stream).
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
import { readFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

/**
 * The policy the site actually sends, read from vercel.json: a copy here would
 * drift, and drift is how a photo host goes missing from img-src unnoticed.
 */
function policyFromVercel() {
    const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
    for (const rule of config.headers ?? []) {
        for (const header of rule.headers ?? []) {
            if (header.key === 'Content-Security-Policy' || header.key === 'Content-Security-Policy-Report-Only') {
                return { name: header.key, value: header.value };
            }
        }
    }
    throw new Error('vercel.json carries no Content-Security-Policy header');
}

const live = process.argv.includes('--live');
const BASE = live ? APP_BASE : 'http://localhost:5199';
const { name: CSP_HEADER, value: CSP } = policyFromVercel();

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
    if (process.platform === 'win32') {
        // The shell's child is the Vite server itself; kill the whole tree.
        spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
        return;
    }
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

const injectedHeader = live ? CSP_HEADER : 'Content-Security-Policy-Report-Only';
await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    return route.fulfill({
        response,
        headers: { ...response.headers(), [injectedHeader.toLowerCase()]: CSP },
    });
});

/** Every origin an image came from, so a host missing from img-src shows up. */
const imageHosts = new Set();
page.on('request', (request) => {
    if (request.resourceType() !== 'image') return;
    try {
        imageHosts.add(new URL(request.url()).origin);
    } catch {
        // data: and blob: images have no origin to check
    }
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

// The recipe's photograph is a signed Supabase Storage link, which is the one
// image host this policy was changed for; the book is followed to whichever
// recipe is first, so the run always sees it.
if (live && household) {
    await page.goto(`${BASE}${base}/kitchen?tab=book`, { waitUntil: 'networkidle' });
    // A recipe's own address is /kitchen/<id>; "find" and "now" are sections.
    const href = await page
        .evaluate((prefix) => {
            const links = [...document.querySelectorAll('a[href]')].filter(
                (a) =>
                    a.getAttribute('href')?.startsWith(`${prefix}/kitchen/`) &&
                    !/\/kitchen\/(find|now)(\?|$)/.test(a.getAttribute('href')),
            );
            // A card showing a photo is the one worth opening: that photo is the
            // Storage image this policy was changed for.
            const withPhoto = links.find((a) => a.querySelector('img'));
            return (withPhoto ?? links[0])?.getAttribute('href') ?? null;
        }, base)
        .catch(() => null);
    if (href) {
        await page.goto(`${BASE}${href}`, { waitUntil: 'networkidle' });
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await sleep(1500);
        record('recipe', await page.evaluate(() => window.__csp ?? []));
        const shown = await page
            .locator('img')
            .evaluateAll((images) =>
                images
                    .filter((image) => image.naturalWidth > 0)
                    .map((image) => `${image.naturalWidth}px ${image.currentSrc.slice(0, 60)}`),
            );
        console.log(`\nRecipe page images that rendered: ${shown.length}`);
        for (const line of shown.slice(0, 6)) console.log(`  ${line}`);
        const photo = shown.find((line) => !line.includes('veldrune-logo'));
        console.log(
            photo
                ? `Recipe photo rendered: ${photo}`
                : 'That recipe has no photo, so this step did not exercise the Storage host.',
        );
    } else {
        console.log('\nThe recipe book showed no recipe link to follow.');
    }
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

// The photographs the app shows come from signed Supabase Storage links, so a
// policy that forgets that origin looks clean until someone opens a photo.
const imgRule = CSP.split(';').map((part) => part.trim()).find((part) => part.startsWith('img-src')) ?? '';
const imgSources = imgRule.split(/\s+/).slice(1);
const selfOrigin = new URL(BASE).origin;
const allowedOrigin = (origin) =>
    imgSources.some((rule) => {
        if (rule === "'self'") return origin === selfOrigin;
        if (rule === 'data:' || rule === 'blob:') return false;
        if (rule.includes('://*.')) return origin.endsWith(rule.replace('https://*', ''));
        return rule.replace(/\/$/, '') === origin;
    });
if (imageHosts.size > 0) {
    console.log('\nImage origins seen:');
    for (const origin of [...imageHosts].sort()) console.log(`  ${allowedOrigin(origin) ? 'ok  ' : 'MISS'}  ${origin}`);
    const missing = [...imageHosts].filter((origin) => !allowedOrigin(origin));
    console.log(missing.length ? `\nNot in img-src: ${missing.join(', ')}` : '\nEvery image origin is in img-src.');
}

await (browser ?? context).close();
stop();
