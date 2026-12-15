/*
  DEVELOPMENT ONLY. Runs the app on sample data and checks it in a real browser.

    npm run check:pages               every check, prints a report
    npm run check:pages -- --shots    also saves a screenshot of every page at every width
    npm run check:pages -- --shots --dark   saves the same pages in the dark scheme
    npm run check:pages -- --headed   shows the browser while it runs
    npm run check:pages -- --build    checks a production build, split into files as deployed
    npm run check:pages -- --only="A,B" --extras   a chunk of pages, plus the print checks and request count
                                                     (a whole run is over 20 minutes: four chunks cover every page)
    npm run check:pages -- --width=601  one width for every page, for the header's tightest edge

  1. Pages: every page at phone, tablet and desktop width shows its main content,
     logs no errors, and doesn't scroll sideways.
  2. Accessibility: every page at desktop and phone width, in light and dark mode,
     scanned with axe-core for WCAG 2.1 A and AA problems (contrast, labels, names,
     roles). The phone pass covers the styles no desktop scan ever sees.
  3. Requests: clicks through a typical session (overview, then each section and back)
     and counts the database requests, so a change that adds requests shows up.

  Exits with code 1 if any page or accessibility check fails. First time only: npx playwright install chromium
*/
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import { build, createServer, preview } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));
/** --width=601 runs only that width, for every page (the edges otherwise run on a subset). */
const WIDTH_ONLY = [...args].find((a) => a.startsWith('--width='))?.split('=')[1] ?? null;
const SHOTS = args.has('--shots') ? path.join(here, 'shots') : null;
/** Saves and checks the pages in the dark scheme, for looking at a night-time screen. */
const DARK = args.has('--dark');

/**
 * Every palette the app ships, read from lib/theme.ts so a new one is printed
 * here the day it is added rather than when someone remembers this list.
 */
const PRINT_PALETTES = (() => {
    const source = readFileSync(path.join(here, '../../src/lib/theme.ts'), 'utf8');
    const start = source.indexOf('export const PALETTES');
    const end = source.indexOf('\n];', start);
    return [...source.slice(start, end).matchAll(/\bid: '([a-z]+)'/g)].map((match) => match[1]);
})();

/**
 * The theme choices the print sweep makes: every palette once, then the default
 * palette at the other modes and contrast levels. Print colours are literals in
 * tokens.css (--print-ink, --print-paper), so no choice may tint a printed sheet.
 */
const PRINT_THEMES = [
    ...PRINT_PALETTES.map((palette) => ({
        label: `${palette}, dark`,
        choice: { mode: 'dark', palette, contrast: 'standard' },
    })),
    { label: 'forest, light soft', choice: { mode: 'light', palette: 'forest', contrast: 'soft' } },
    { label: 'forest, light high', choice: { mode: 'light', palette: 'forest', contrast: 'high' } },
    { label: 'forest, dark high', choice: { mode: 'dark', palette: 'forest', contrast: 'high' } },
];

/** Each page, and an element that only appears once its content has loaded. */
const ALL_PAGES = [
    ['Dashboard', '/app', '.app-header'],
    ['New household', '/new-household', '#householdName'],
    // An account in no household yet: the first-run welcome and Create household
    ['New account welcome', '/app?newuser=1', '#householdName'],
    // The same welcome with invitations waiting: the page names the households
    ['Welcome, invited', '/app?newuser=1&invited=1', '.invitations-block'],
    // Profile > Household lists invitations quietly, with no buttons
    ['Profile invitations', '/account?tab=household&invited=1', '#account-invitations'],
    // The gate RequireAuth shows an account that hasn't opened its confirmation link
    ['Confirm email', '/app?unconfirmed=1', '.auth-page'],
    ['Overview', '/h/h1', '.today-card'],
    ['Calendar', '/h/h1/calendar', '.calendar'],
    // A Google connection past the seven-day Testing expiry: the Host bar warns
    ['Calendar sync stopped', '/h/h1/calendar?oldsync=1', '.host-bar__alert'],
    ['Forecast', '/h/h1/calendar/forecast', '.forecast-day'],
    ['Shopping', '/h/h1/shopping', '.ledger-row'],
    ['Shopping location', '/h/h1/shopping', '.shop-location'],
    // A household that hasn't set its ZIP yet: no distances, no stock, no weather
    // (page names carry no commas: --only splits its list on them)
    // Kroger's per-store stock beside the list items (kroger_stock_phase75)
    ['Shopping stock', '/h/h1/shopping', '.shop-item__stock'],
    ['Shopping no ZIP', '/h/h1/shopping?nohome=1', '.shop-location__note .link'],
    ['Manage no ZIP', '/h/h1/manage?nohome=1', '.location-form__empty'],
    // A place with no grocery stores inside the radius
    ['Our stores none nearby', '/h/h1/shopping?tab=stores&near=00001', '.stores-empty'],
    ['Spending', '/h/h1/shopping?tab=spending', '.ledger-row'],
    ['Our stores', '/h/h1/shopping?tab=stores', '.store-result'],
    // The map resting: Kroger's own branch list still shows, with the map's error above it
    ['Our stores without the map', '/h/h1/shopping?tab=stores&nomap=1', '.store-result'],
    // No map instance is asked at all (both public ones were dropped): the page
    // says so and Kroger's own branch list still shows
    ['Our stores no map source', '/h/h1/shopping?tab=stores&nosource=1', '.stores-empty'],
    // A kept answer served while the map rests: the stores still show, with the day
    // they were looked up said above them
    ['Our stores a stale answer', '/h/h1/shopping?tab=stores&stale=1', '.store-result'],
    ['Offers', '/h/h1/shopping?tab=offers', '.offer-row'],
    ['Deals', '/h/h1/shopping?tab=deals', '.ledger-row'],
    ['Weekly ad', '/h/h1/shopping?tab=ad', '.ad-card'],
    // One ad opened from its card: its flyer's prices as picture cards
    ['Weekly ad opened', '/h/h1/shopping?tab=ad&place=s5', '.ad-item'],
    ['Rewards', '/h/h1/shopping?tab=rewards', '.ledger-row'],
    ['Lists', '/h/h1/shopping?tab=lists', '.list-tab'],
    ['Lists (old link)', '/h/h1/lists', '.list-tab'],
    ['Kitchen overview', '/h/h1/kitchen', '.kitchen-overview'],
    ['Recipe book', '/h/h1/kitchen?tab=book', '.plate'],
    ['Recipe book one book', '/h/h1/kitchen?tab=book&book=bk1', '.plate'],
    ['Recipe', '/h/h1/kitchen/r1', '.folio__title'],
    ['Find recipes', '/h/h1/kitchen/find', '.find-tabs'],
    ['What can I make', '/h/h1/kitchen/now', '.cook-now__filters'],
    ['Kitchen meals', '/h/h1/kitchen?tab=meals', '.meals-item'],
    ['Kitchen pantry', '/h/h1/kitchen?tab=pantry', '.pantry-item'],
    ['Chores', '/h/h1/chores', '.ledger-row'],
    ['Chores schedule', '/h/h1/chores?tab=schedule', '#schedule-title'],
    ['Chores list', '/h/h1/chores?tab=list', '#chore-library'],
    ['Chores home', '/h/h1/chores?tab=home', '.home-job'],
    ['Chores allowance', '/h/h1/chores?tab=allowance', '.allowance-value'],
    ['Chore schedule', '/h/h1/chores?tab=schedule', '.page-head__title'],
    ['Chore list', '/h/h1/chores?tab=list', '.ledger-row'],
    ['Pets', '/h/h1/pets', '.routine-row'],
    ['Pets manager', '/h/h1/pets?tab=pets', '.pet-manage'],
    ['Pets routines', '/h/h1/pets?tab=routines', '#routines-title'],
    ['Pet routines', '/h/h1/pets?tab=routines', '.ledger-row'],
    ['Garden', '/h/h1/garden', '.garden-month-nav'],
    ['Garden calendar', '/h/h1/garden?tab=calendar', '.garden-bar'],
    ['Our garden', '/h/h1/garden?tab=garden', '.garden-planting'],
    ['Garden library', '/h/h1/garden?tab=library', '.library-card'],
    ['Crop page', '/h/h1/garden/tomato', '.crop-card'],
    ['Houseplants', '/h/h1/plants', '.plant-card'],
    ['Houseplant', '/h/h1/plants/hp1', '.plant-photos .made-it__thumb img'],
    ['Plant library', '/h/h1/plants/library/128931', '.taxon-ladder'],
    ['Allowance', '/h/h1/chores?tab=allowance', '.stat'],
    ['Home jobs', '/h/h1/chores?tab=home', '.home-job'],
    // Health opens on Today since health_nutrition_journal_phase79; Food is its own view
    ['Health', '/h/h1/health', '.food-section'],
    ['Health food', '/h/h1/health?tab=food', '.food-meal'],
    ['Health food as a member', '/h/h1/health?tab=food&as=member', '.food-meal'],
    ['Health workouts', '/h/h1/health?tab=workouts', '.routine'],
    ['Health goals', '/h/h1/health?tab=goals', '.goal-row'],
    // The member's side (?as=member signs in as Ana): her own rows and a joined household goal
    ['Health as a member', '/h/h1/health?as=member', '.food-section'],
    ['Health goals as a member', '/h/h1/health?tab=goals&as=member', '.goal-row'],
    ['Health workouts as a member', '/h/h1/health?tab=workouts&as=member', '.routine'],
    ['Health medicines', '/h/h1/health?tab=meds&meds=list', '.ledger-row'],
    ['Health caregivers', '/h/h1/health?tab=meds&meds=care', '.ledger-row'],
    ['Health journal', '/h/h1/health?tab=journal', '#journal-new'],
    ['Health visit summary', '/h/h1/health?tab=journal&summary=e1', '.visit-summary'],
    ['Health emergency', '/h/h1/health?tab=emergency', '.emergency-card'],
    ['Health journal as a member', '/h/h1/health?tab=journal&as=member', '#journal-new'],
    ['Health emergency as a member', '/h/h1/health?tab=emergency&as=member', '.emergency-card'],
    ['Health meds as a member', '/h/h1/health?tab=meds&as=member', '.ledger-row'],
    ['Health meds list as a member', '/h/h1/health?tab=meds&meds=list&as=member', '.ledger-row'],
    ['Meds (old link)', '/h/h1/meds', '.ledger-row'],
    ['Messages', '/messages/cv1', '.bubble'],
    ['Messages inbox', '/messages', '.inbox-row'],
    ['Message search', '/messages?q=milk', '.search-result'],
    ['Budget', '/h/h1/budget', '.budget-month-nav'],
    ['Budget balances', '/h/h1/budget?tab=balances', '.budget-owe'],
    ['Budget bills', '/h/h1/budget?tab=bills', '.budget-bill'],
    ['Budget settings', '/h/h1/budget?tab=settings', '.budget-choice'],
    ['Trends', '/h/h1/budget?tab=trends', '.chart__columns'],
    ['Trends items', '/h/h1/budget?tab=trends&trend=items', '.bar-list'],
    ['Trends (old link)', '/h/h1/trends?tab=items', '.bar-list'],
    ['Manage', '/h/h1/manage', '.manage-grid'],
    ['Manage location', '/h/h1/manage', '.location-panel'],
    ['Emergency (old link)', '/h/h1/emergency', '.emergency-card'],
    ['Profile', '/account', '#profileName'],
    ['Profile appearance', '/account?tab=appearance', '.appearance'],
    ['Profile health', '/account?tab=health', '.diet-checks'],
    ['Profile emergency', '/account?tab=emergency', '.emergency-form__group'],
    ['Profile weather', '/account?tab=weather', '.profile-choices'],
    ['Profile notifications', '/account?tab=notifications', '.push-kinds__list'],
    ['Profile household', '/account?tab=household', '.profile-setting'],
    ['Account', '/account?tab=account', '#confirm-delete'],
    // Your side of the support queue, and the platform admin dashboard (its own shell).
    // The stand-in answers is_platform_admin with true so these pages can be checked.
    ['Report a problem', '/account/reports', '.admin-list'],
    ['Feature requests', '/account/requests', '.request-board'],
    ['Your feature requests', '/account/requests?tab=yours', '.admin-row'],
    ['Request a feature', '/account/requests?tab=new', '.section__form'],
    ['Admin overview', '/admin', '.admin-chart'],
    ['Admin overview (all time)', '/admin?days=all', '.admin-chart'],
    ['Admin as a non-admin', '/admin?notadmin=1', '.admin-denied'],
    ['Admin usage', '/admin/usage', '.admin-chart'],
    ['Admin usage over a year', '/admin/usage?weeks=52&feature=recipes', '.admin-chart'],
    ['Admin users', '/admin/users', '.admin-card'],
    ['Admin households', '/admin/households', '.admin-summary'],
    ['Admin households search', '/admin/households?q=Hollis', '.admin-card'],
    ['Admin households archived', '/admin/households?q=Hollis&archived=1', '.admin-card'],
    ['Admin issues', '/admin/issues', '.admin-card'],
    ['Admin feature requests', '/admin/issues?inbox=requests', '.admin-card'],
    ['Admin errors', '/admin/errors', '.admin-card'],
    ['Admin errors, fixed', '/admin/errors?status=fixed', '.empty-line'],
    ['Admin prices', '/admin/prices', '.admin-chart'],
    ['Admin prices over a year', '/admin/prices?weeks=52&pdays=365&ustore=Kroger', '.admin-chart'],
    ['Admin sources', '/admin/sources', '.admin-facts'],
    ['Admin integrations', '/admin/integrations', '.admin-card'],
    // A household past the seven-day Testing expiry: the card says sync stopped
    // Since the consent screen was published (GOOGLE_TESTING_MODE is false) Google no
    // longer stops a connection on a seven-day clock, so what a Host sees is the
    // failure itself: the sample's connection last answered 401
    ['Admin sync failure', '/admin/integrations?oldsync=1', '.admin-error'],
    ['Admin audit', '/admin/audit', '.admin-card'],
    ['Welcome', '/welcome', '.welcome'],
    ['Sign in', '/sign-in?signedout=1', '#email'],
    ['Sign up', '/sign-up?signedout=1', '#fullName'],
    ['Privacy', '/privacy', '.legal'],
    ['Terms', '/terms', '.legal'],
    ['Contact', '/contact', '.legal'],
    ['Save recipe link', '/save-recipe?url=https%3A%2F%2Fexample.com', '.find-tabs'],
];

// --only=Rewards,Meds checks just those pages (by name, any case), and skips the request count
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7).toLowerCase().split(',');
// --extras keeps the print checks and the request count with --only, so a suite run
// split into chunks still covers them (a full run is over 20 minutes on this PC)
const EXTRAS = args.has('--extras');
const PAGES = ONLY ? ALL_PAGES.filter(([name]) => ONLY.includes(name.toLowerCase())) : ALL_PAGES;

const WIDTHS = [
    ['phone', 390, 844],
    ['tablet', 768, 1024],
    ['desktop', 1280, 900],
];

/**
 * The two widths on either side of a breakpoint handover, where the header's row is
 * tightest (601) or just inside the wide band (1024). They run on the pages below
 * rather than all 116, which kept the whole run at 26 minutes for a header that is
 * the same on every page; --width=601 runs one of them everywhere when the edge
 * itself is in question (Dec 12, 2026).
 */
const EDGE_WIDTHS = [
    ['narrow', 601, 900],
    ['wide', 1024, 900],
];

/** The pages the edge widths cover: the densest headers and the widest content. */
const EDGE_PAGES = new Set(
    [
        'Dashboard',
        'New account welcome',
        'Welcome, invited',
        'Overview',
        'Calendar',
        'Shopping',
        'Recipe book',
        'Recipe',
        'Kitchen overview',
        'Kitchen meals',
        'Chores schedule',
        'Pets',
        'Garden',
        'Houseplants',
        'Health food',
        'Health workouts',
        'Health journal',
        'Messages',
        'Budget',
        'Trends',
        'Manage',
        'Profile',
        'Profile notifications',
        'Account',
        'Report a problem',
        'Admin overview',
        'Admin prices',
        'Admin issues',
        'Admin audit',
    ].map((name) => name.toLowerCase()),
);

/** The session for counting requests: each household section, returning to the overview between. */
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** A library recipe for TheMealDB stand-in below. */
const LIBRARY_MEAL = {
    idMeal: '90001',
    strMeal: 'Chicken and Pepper Skillet',
    strCategory: 'Chicken',
    strArea: 'American',
    strInstructions: 'Brown the chicken.\nAdd the peppers and onion.\nSimmer until done.',
    strMealThumb: null,
    strSource: null,
    strIngredient1: 'Chicken Thighs',
    strMeasure1: '1 lb',
    strIngredient2: 'Red Pepper',
    strMeasure2: '2',
    strIngredient3: 'Onion',
    strMeasure3: '1',
    strIngredient4: 'Olive Oil',
    strMeasure4: '2 tbsp',
};

/** Answers the recipe library (TheMealDB) with sample data, so checks don't depend on the internet. */
async function standInLibrary(context) {
    await context.route('https://www.themealdb.com/**', (route) => {
        const url = new URL(route.request().url());
        const name = url.pathname.split('/').pop();
        const meals =
            name === 'list.php'
                ? ['Chicken Thighs', 'Red Pepper', 'Onion', 'Eggs', 'Lettuce'].map((strIngredient) => ({ strIngredient }))
                : name === 'filter.php'
                  ? [{ idMeal: LIBRARY_MEAL.idMeal, strMeal: LIBRARY_MEAL.strMeal, strMealThumb: null }]
                  : name === 'lookup.php' || name === 'search.php'
                    ? [LIBRARY_MEAL]
                    : null;
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ meals }) });
    });
}

/** Answers the National Weather Service with a sample forecast for today and tonight. */
async function standInWeather(context) {
    await context.route('https://api.weather.gov/**', (route) => {
        const url = new URL(route.request().url());
        if (url.pathname.startsWith('/points/')) {
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ properties: { forecast: 'https://api.weather.gov/gridpoints/OHX/50,57/forecast', relativeLocation: { properties: { city: 'Nashville', state: 'TN' } } } }) });
        }
        const d = new Date();
        const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const dayAfter = (offset) => {
            const date = new Date(d);
            date.setDate(d.getDate() + offset);
            return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        };
        const tomorrow = dayAfter(1);
        const periods = [
            { name: 'Today', startTime: `${day}T06:00:00-06:00`, isDaytime: true, temperature: 54, temperatureUnit: 'F', windSpeed: '5 to 10 mph', windDirection: 'SW', shortForecast: 'Partly Sunny', detailedForecast: 'Partly sunny, with a high near 54.', probabilityOfPrecipitation: { value: 20 } },
            { name: 'Tonight', startTime: `${day}T18:00:00-06:00`, isDaytime: false, temperature: 33, temperatureUnit: 'F', windSpeed: '5 mph', windDirection: 'NW', shortForecast: 'Mostly Clear', detailedForecast: 'Mostly clear, with a low around 33.', probabilityOfPrecipitation: { value: 10 } },
            // A hard freeze tomorrow night, so the houseplant advice shows
            { name: 'Saturday', startTime: `${tomorrow}T06:00:00-06:00`, isDaytime: true, temperature: 38, temperatureUnit: 'F', windSpeed: '10 mph', windDirection: 'N', shortForecast: 'Cloudy', probabilityOfPrecipitation: { value: 20 } },
            { name: 'Saturday Night', startTime: `${tomorrow}T18:00:00-06:00`, isDaytime: false, temperature: 19, temperatureUnit: 'F', windSpeed: '10 mph', windDirection: 'N', shortForecast: 'Clear', probabilityOfPrecipitation: { value: 0 } },
            // A few more days, so the calendar and the forecast page have a week to show
            { name: 'Sunday', startTime: `${dayAfter(2)}T06:00:00-06:00`, isDaytime: true, temperature: 46, temperatureUnit: 'F', windSpeed: '5 mph', windDirection: 'NW', shortForecast: 'Mostly Sunny', probabilityOfPrecipitation: { value: 0 } },
            { name: 'Sunday Night', startTime: `${dayAfter(2)}T18:00:00-06:00`, isDaytime: false, temperature: 29, temperatureUnit: 'F', windSpeed: '5 mph', windDirection: 'NW', shortForecast: 'Partly Cloudy', probabilityOfPrecipitation: { value: 10 } },
            { name: 'Monday', startTime: `${dayAfter(3)}T06:00:00-06:00`, isDaytime: true, temperature: 51, temperatureUnit: 'F', windSpeed: '10 to 15 mph', windDirection: 'S', shortForecast: 'Rain Likely', probabilityOfPrecipitation: { value: 60 } },
            { name: 'Monday Night', startTime: `${dayAfter(3)}T18:00:00-06:00`, isDaytime: false, temperature: 35, temperatureUnit: 'F', windSpeed: '10 mph', windDirection: 'S', shortForecast: 'Rain', probabilityOfPrecipitation: { value: 70 } },
            { name: 'Tuesday', startTime: `${dayAfter(4)}T06:00:00-06:00`, isDaytime: true, temperature: 44, temperatureUnit: 'F', windSpeed: '10 mph', windDirection: 'W', shortForecast: 'Slight Chance Rain', probabilityOfPrecipitation: { value: 30 } },
        ];
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ properties: { periods } }) });
    });
}

/** Answers iNaturalist and GBIF (the plant library) with a sample orchid, so checks don't use the internet. */
const SAMPLE_TAXON = {
    id: 128931,
    name: 'Cattleya dowiana',
    rank: 'species',
    preferred_common_name: "Dow's Cattleya",
    is_active: true,
    default_photo: null,
    taxon_photos: [],
    wikipedia_url: null,
    wikipedia_summary: 'Cattleya dowiana is a species of orchid native to Costa Rica and Colombia.',
    ancestors: [
        ['kingdom', 'Plantae', 47126],
        ['phylum', 'Tracheophyta', 211194],
        ['subphylum', 'Angiospermae', 47125],
        ['class', 'Liliopsida', 47163],
        ['order', 'Asparagales', 47218],
        ['family', 'Orchidaceae', 47217],
        ['subfamily', 'Epidendroideae', 636200],
        ['tribe', 'Epidendreae', 636201],
        ['subtribe', 'Laeliinae', 636202],
        ['genus', 'Cattleya', 49345],
    ].map(([rank, name, id]) => ({ id, rank, name })),
    children: [{ id: 128932, name: 'Cattleya dowiana aurea', rank: 'variety', preferred_common_name: null, is_active: true }],
};

async function standInPlants(context) {
    await context.route('https://api.inaturalist.org/**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total_results: 1, results: [SAMPLE_TAXON] }) }),
    );
    await context.route('https://api.gbif.org/**', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ usageKey: 2803434, scientificName: 'Cattleya dowiana Bateman & Rchb.f.', canonicalName: 'Cattleya dowiana', rank: 'SPECIES', status: 'ACCEPTED', matchType: 'EXACT' }),
        }),
    );
}

const retried = [];

async function checkPages(context, base) {
    const failures = [];
    const page = await context.newPage();
    let errors = [];
    page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text().slice(0, 160));
    });
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));

    const plans = WIDTH_ONLY
        ? [...WIDTHS, ...EDGE_WIDTHS]
              .filter(([, w]) => String(w) === WIDTH_ONLY)
              .map(([width, w, h]) => ({ width, w, h, pages: PAGES }))
        : [
              ...WIDTHS.map(([width, w, h]) => ({ width, w, h, pages: PAGES })),
              ...EDGE_WIDTHS.map(([width, w, h]) => ({
                  width,
                  w,
                  h,
                  pages: PAGES.filter(([name]) => EDGE_PAGES.has(name.toLowerCase())),
              })),
          ];
    if (plans.length === 0) {
        console.log(`No width is ${WIDTH_ONLY}px; the widths are 390, 601, 768, 1024 and 1280.`);
        await page.close();
        return failures;
    }

    for (const { width, w, h, pages } of plans) {
        await page.setViewportSize({ width: w, height: h });
    // A device asking for dark: the theme follows it unless one was chosen on this device
    await page.emulateMedia({ colorScheme: DARK ? 'dark' : 'light' });
        const line = [];
        for (const [name, url, selector] of pages) {
            errors = [];
            await page.goto(base + url);
            const appears = () =>
                page.waitForSelector(selector, { state: 'attached', timeout: 15000 }).then(() => true, () => false);
            let shown = await appears();
            // One reload before calling it a failure: on a busy machine a page now and then
            // misses its first load (seen once in 37 x 3 on Dec 3, 2026). Retries are printed.
            if (!shown) {
                errors = [];
                await page.reload();
                shown = await appears();
                if (shown) retried.push(`${name} (${width})`);
            }
            await page.waitForTimeout(300);
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

            const problems = [];
            if (!shown) problems.push(`never showed ${selector}`);
            if (overflow > 1) problems.push(`scrolls sideways by ${overflow}px`);
            for (const e of errors) problems.push(`error: ${e}`);

            if (SHOTS) {
                const suffix = DARK ? '-dark' : '';
                await page.screenshot({ path: path.join(SHOTS, `${width}-${slug(name)}${suffix}.png`), fullPage: true });
            }
            if (problems.length) failures.push({ name, width, problems });
            line.push(problems.length ? `✗ ${name}` : `✓ ${name}`);
        }
        console.log(`  ${width.padEnd(8)}${line.filter((l) => l.startsWith('✗')).length ? line.join('  ') : `all ${pages.length} pages ok`}`);
    }
    await page.close();
    return failures;
}

/** The WCAG rules axe-core checks: 2.0 and 2.1, levels A and AA. */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/**
 * Waits until nothing on the page is still animating. Cards fade in (motion), and a
 * scan taken mid-fade reads the text as too faint: on a slow machine such as GitHub's,
 * a fixed pause wasn't enough. Gives up after 5 seconds and scans anyway.
 */
async function settled(page) {
    await page.waitForTimeout(150);
    await page
        .waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 5000, polling: 100 })
        .catch(() => null);
    await page.waitForTimeout(150);
}

/**
 * Scans the page, then measures contrast once more after a pause when contrast is the
 * only thing wrong: a card whose data arrived late can still be fading, and faded text
 * reads as too faint. A real contrast problem fails both scans; an animation frame
 * passes the second.
 */
async function scanAccessibility(page) {
    const first = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    if (!first.violations.some((v) => v.id === 'color-contrast')) return first;
    await page.waitForTimeout(600);
    await settled(page);
    return new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
}

const DESKTOP = { width: 1280, height: 900 };
/** Where the header shows the invitation as a round envelope with its count */
const TABLET = { width: 768, height: 1024 };
/** A modern phone: the narrow column where the phone styles apply. */
const PHONE = { width: 390, height: 844 };

/**
 * Every page in light and dark mode, at desktop and phone width; problems grouped
 * by rule, with where each was found. The phone pass matters because touch sizing,
 * the single-pane lists and the phone header are styles no desktop scan ever sees.
 * The same page is resized instead of reloaded, so the extra pass costs a scan, not
 * a visit.
 */
async function checkAccessibility(browser, base) {
    const byRule = new Map();
    for (const scheme of ['light', 'dark']) {
        const context = await browser.newContext({ colorScheme: scheme, viewport: DESKTOP });
        await standInLibrary(context);
        await standInWeather(context);
        await standInPlants(context);
        const page = await context.newPage();
        for (const [name, url, selector] of PAGES) {
            await page.goto(base + url);
            await page.waitForSelector(selector, { state: 'attached', timeout: 15000 }).catch(() => null);
            await settled(page);
            for (const [label, viewport] of [['desktop', DESKTOP], ['phone', PHONE]]) {
                await page.setViewportSize(viewport);
                await settled(page);
                const { violations } = await scanAccessibility(page);
                for (const v of violations) {
                    const entry = byRule.get(v.id) ?? { help: v.help, impact: v.impact, where: [] };
                    for (const node of v.nodes.slice(0, 3)) {
                        entry.where.push(`${name} (${label}, ${scheme}): ${node.target.join(' ')}`);
                    }
                    byRule.set(v.id, entry);
                }
            }
        }
        await context.close();
    }
    return byRule;
}

/**
 * The two panels a page scan never sees, because they exist only while open: the
 * header's invitation detail and the phone menu's invitation block. Each is opened,
 * then scanned in light and dark at the width it is used at, so the words and the
 * Accept/Decline buttons inside them are checked like any other screen.
 */
async function checkOpenPanels(browser, base) {
    const failures = [];
    for (const scheme of ['light', 'dark']) {
        const context = await browser.newContext({ colorScheme: scheme, viewport: DESKTOP });
        const page = await context.newPage();
        const scan = async (label, viewport) => {
            await page.setViewportSize(viewport);
            await settled(page);
            const { violations } = await scanAccessibility(page);
            for (const v of violations) {
                for (const node of v.nodes.slice(0, 3)) {
                    failures.push(
                        `${label} (${viewport.width}px, ${scheme}): ${v.id} - ${v.help} at ${node.target.join(' ')}`,
                    );
                }
            }
        };
        try {
            await page.goto(`${base}/app?newuser=1&invited=1`);
            await page.waitForSelector('.app-header__invite', { timeout: 15000 });
            await page.locator('.app-header__invite').click();
            await page.waitForSelector('.invite-detail', { state: 'visible', timeout: 10000 });
            await scan('Header invitation', DESKTOP);
            await scan('Header invitation', TABLET);
            await page.keyboard.press('Escape');
            await page.setViewportSize(PHONE);
            await page.locator('.header-menu__button').click();
            await page.waitForSelector('.header-menu__invites', { state: 'visible', timeout: 10000 });
            await scan('Phone menu invitation', PHONE);
        } catch (err) {
            failures.push(`${scheme}: ${String(err).split('\n')[0]}`);
        }
        await context.close();
    }
    return failures;
}

/**
 * The price-history dialog exists only while open, so no page scan ever sees it.
 * It is opened from a list item's price editor and scanned at desktop and phone
 * width in light and dark, with its chart and again with its table showing, since
 * the two are two different layouts of the same figures.
 */
async function checkPriceHistoryDialog(browser, base) {
    const failures = [];
    for (const scheme of ['light', 'dark']) {
        const context = await browser.newContext({ colorScheme: scheme, viewport: DESKTOP });
        await standInLibrary(context);
        await standInWeather(context);
        await standInPlants(context);
        const page = await context.newPage();
        const scan = async (label, viewport) => {
            await page.setViewportSize(viewport);
            await settled(page);
            const { violations } = await new AxeBuilder({ page })
                .withTags(WCAG_TAGS)
                .include('.price-history-dialog')
                .analyze();
            for (const v of violations) {
                for (const node of v.nodes.slice(0, 3)) {
                    failures.push(`${label} (${viewport.width}px, ${scheme}): ${v.id} - ${v.help} at ${node.target.join(' ')}`);
                }
            }
        };
        try {
            await page.goto(`${base}/h/h1/shopping`);
            await page.waitForSelector('.ledger-row', { state: 'attached', timeout: 15000 });
            // Olive oil by name: it is the item the sample gives five prices, and the
            // first row of the list may have none. An empty dialog would pass a scan
            // by having nothing to look at.
            await page.getByRole('button', { name: /Price for Olive oil|Estimated price for Olive oil/ }).click();
            await page.getByRole('button', { name: 'Price history' }).click();
            await page.getByRole('dialog', { name: 'Price history: Olive oil' }).waitFor({ timeout: 15000 });
            if ((await page.locator('.price-history-dialog .price-chart__point').count()) === 0) {
                throw new Error('the dialog opened with no prices, so there was nothing to scan');
            }
            await scan('Price history chart', DESKTOP);
            await scan('Price history chart', PHONE);
            const toggle = page.getByRole('button', { name: 'Show as table' }).first();
            if (await toggle.count()) {
                await toggle.click();
                await page.waitForSelector('.price-history-dialog table', { state: 'visible', timeout: 10000 });
            }
            await scan('Price history table', PHONE);
            await scan('Price history table', DESKTOP);
        } catch (err) {
            failures.push(`${scheme}: ${String(err).split('\n')[0]}`);
        }
        await context.close();
    }
    return failures;
}

/**
 * Two more dialogs that exist only while open: the garden's ZIP and Say it. Both
 * are opened from their real button and scanned at desktop and phone width in
 * light and dark, since a page scan never sees inside a modal.
 */
async function checkShortDialogs(browser, base) {
    const dialogs = [
        { label: 'Garden ZIP', path: '/h/h1/garden', trigger: 'Change location', title: "Where's the garden?" },
        { label: 'Say it', path: '/h/h1/shopping', trigger: 'Say it', title: 'Say what you need' },
        { label: 'Put away', path: '/h/h1/shopping', trigger: /^Put away/, title: 'Put it in the pantry' },
        { label: 'Add a receipt', path: '/h/h1/shopping?tab=spending', trigger: 'Add a receipt', title: 'Add a receipt' },
        { label: 'Rewards checkout', path: '/h/h1/shopping?tab=rewards', trigger: 'Show at checkout', title: 'Kroger Plus' },
    ];
    const failures = [];
    for (const dialog of dialogs) {
        for (const scheme of ['light', 'dark']) {
            const context = await browser.newContext({ colorScheme: scheme, viewport: DESKTOP });
            await standInLibrary(context);
            await standInWeather(context);
            await standInPlants(context);
            const page = await context.newPage();
            const scan = async (viewport) => {
                await page.setViewportSize(viewport);
                await settled(page);
                const { violations } = await new AxeBuilder({ page })
                    .withTags(WCAG_TAGS)
                    .include('[role="dialog"]')
                    .analyze();
                for (const v of violations) {
                    for (const node of v.nodes.slice(0, 3)) {
                        failures.push(`${dialog.label} (${viewport.width}px, ${scheme}): ${v.id} - ${v.help} at ${node.target.join(' ')}`);
                    }
                }
            };
            try {
                await page.goto(`${base}${dialog.path}`);
                await page.getByRole('button', { name: dialog.trigger }).first().click();
                await page.getByRole('dialog', { name: dialog.title }).waitFor({ timeout: 20000 });
                await scan(DESKTOP);
                await scan(PHONE);
            } catch (err) {
                failures.push(`${dialog.label} (${scheme}): ${String(err).split('\n')[0]}`);
            }
            await context.close();
        }
    }
    return failures;
}

/**
 * The Scan to add dialog exists only while open and only shows the Open Food
 * Facts credit after a lookup answers with one of its products, so a page scan
 * never sees it. It is opened from the pantry, a barcode is typed in against a
 * stand-in Open Food Facts answer, and the review is scanned at desktop and
 * phone width in light and dark.
 */
async function checkScanDialog(browser, base) {
    const failures = [];
    for (const scheme of ['light', 'dark']) {
        const context = await browser.newContext({ colorScheme: scheme, viewport: DESKTOP });
        await standInLibrary(context);
        await standInWeather(context);
        await standInPlants(context);
        await context.route('https://world.openfoodfacts.org/**', (route) =>
            route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    status: 1,
                    product: { product_name: 'Rolled Oats', brands: 'Sample Mill', quantity: '18 oz' },
                }),
            }),
        );
        const page = await context.newPage();
        const scan = async (viewport) => {
            await page.setViewportSize(viewport);
            await settled(page);
            const { violations } = await new AxeBuilder({ page })
                .withTags(WCAG_TAGS)
                .include('[role="dialog"]')
                .analyze();
            for (const v of violations) {
                for (const node of v.nodes.slice(0, 3)) {
                    failures.push(`Scan to add (${viewport.width}px, ${scheme}): ${v.id} - ${v.help} at ${node.target.join(' ')}`);
                }
            }
        };
        try {
            await page.goto(`${base}/h/h1/kitchen?tab=pantry`);
            await page.waitForSelector('.pantry-item', { state: 'attached', timeout: 15000 });
            await page.getByRole('button', { name: 'Scan to add' }).click();
            await page.getByRole('dialog', { name: 'Scan to add' }).waitFor({ timeout: 20000 });
            await page.locator('#typedBarcode').fill('999000000001');
            await page.getByRole('button', { name: 'Look up' }).click();
            const credit = page.locator('.scan-review__source').filter({ hasText: 'Open Food Facts contributors' });
            await credit.first().waitFor({ timeout: 15000 });
            if ((await credit.count()) === 0) throw new Error('the Open Food Facts credit did not show');
            await scan(DESKTOP);
            await scan(PHONE);
        } catch (err) {
            failures.push(`Scan to add (${scheme}): ${String(err).split('\n')[0]}`);
        }
        await context.close();
    }
    return failures;
}

/**
 * The printed emergency card must stay black on white in either theme, keep each
 * card whole, and leave the app chrome and the page description off the paper.
 * A print stylesheet is easy to break from a distance, so it is checked here.
 */
async function checkEmergencyPrint(browser, base) {
    const failures = [];
    for (const scheme of ['light', 'dark']) {
        const context = await browser.newContext({ colorScheme: scheme, viewport: { width: 1024, height: 900 } });
        const page = await context.newPage();
        await page.goto(`${base}/h/h1/emergency`);
        await page.waitForSelector('.emergency-card', { timeout: 15000 }).catch(() => null);
        await page.emulateMedia({ media: 'print' });
        const problems = await page.evaluate(() => {
            const card = document.querySelector('.emergency-card');
            if (!card) return ['no emergency card showed'];
            const found = [];
            const text = card.querySelector('.emergency-card__list dd') ?? card.querySelector('.emergency-card__name');
            const style = (el) => (el ? getComputedStyle(el) : null);
            if (style(text)?.color !== 'rgb(0, 0, 0)') found.push(`card text is ${style(text)?.color}, not black`);
            const intro = document.querySelector('.page-head__purpose');
            if (intro && style(intro).display !== 'none') found.push('the page description prints');
            const header = document.querySelector('.app-header');
            if (header && style(header).display !== 'none') found.push('the app header prints');
            if (style(card).breakInside !== 'avoid') found.push('a card may split across pages');
            const badge = card.querySelector('.emergency-badge');
            if (badge && style(badge).borderTopColor !== 'rgb(0, 0, 0)') found.push(`a badge border is ${style(badge).borderTopColor}`);
            return found;
        });
        for (const problem of problems) failures.push(`${scheme}: ${problem}`);
        await context.close();
    }
    return failures;
}

/**
 * The printed visit summary is a page to take to a doctor: black on white in
 * either theme, alone on the paper, and without its Back and Print buttons. The
 * emergency card is checked the same way.
 */
async function checkVisitSummaryPrint(browser, base) {
    const failures = [];
    for (const scheme of ['light', 'dark']) {
        const context = await browser.newContext({ colorScheme: scheme, viewport: { width: 1024, height: 900 } });
        const page = await context.newPage();
        await page.goto(`${base}/h/h1/health?tab=journal&summary=e1`);
        await page.waitForSelector('.visit-summary', { timeout: 15000 }).catch(() => null);
        await page.emulateMedia({ media: 'print' });
        const problems = await page.evaluate(() => {
            const summary = document.querySelector('.visit-summary');
            if (!summary) return ['no visit summary showed'];
            const found = [];
            const style = (el) => (el ? getComputedStyle(el) : null);
            const heading = summary.querySelector('h1');
            if (style(heading)?.color !== 'rgb(0, 0, 0)') found.push(`the heading is ${style(heading)?.color}, not black`);
            const entry = summary.querySelector('.visit-summary__list li');
            if (entry && style(entry).color !== 'rgb(0, 0, 0)') found.push(`an entry is ${style(entry).color}, not black`);
            if (style(summary).visibility !== 'visible') found.push('the summary is hidden on paper');
            const actions = summary.querySelector('.visit-summary__actions');
            if (actions && style(actions).display !== 'none') found.push('the Back and Print buttons print');
            // Everything else on the page is off the paper, including the journal behind it
            const behind = document.querySelector('.page-head');
            if (behind && style(behind).visibility !== 'hidden') found.push('the page behind the summary prints');
            const header = document.querySelector('.app-header');
            if (header && style(header).visibility !== 'hidden') found.push('the app header prints');
            if (style(document.body).backgroundColor !== 'rgb(255, 255, 255)') {
                found.push(`the page is ${style(document.body).backgroundColor}, not white`);
            }
            return found;
        });
        for (const problem of problems) failures.push(`${scheme}: ${problem}`);
        await context.close();
    }
    return failures;
}

/**
 * Print colours are literals in tokens.css, so no palette, mode or contrast can
 * tint a printed sheet. That holds only while nothing starts deriving them, so
 * every palette is printed here once: black text on a white page, both sheets.
 */
async function checkPrintPalettes(browser, base) {
    const failures = [];
    const sheets = [
        { name: 'emergency card', path: '/h/h1/emergency', wait: '.emergency-card', text: '.emergency-card__name' },
        {
            name: 'visit summary',
            path: '/h/h1/health?tab=journal&summary=e1',
            wait: '.visit-summary',
            text: '.visit-summary h1',
        },
    ];
    for (const theme of PRINT_THEMES) {
        const context = await browser.newContext({ viewport: { width: 1024, height: 900 } });
        // Chosen before the first paint, as the app does on a device that has one saved
        await context.addInitScript((choice) => {
            localStorage.setItem('veldrune-theme', JSON.stringify(choice));
        }, theme.choice);
        const page = await context.newPage();
        for (const sheet of sheets) {
            try {
                await page.goto(`${base}${sheet.path}`);
                await page.waitForSelector(sheet.wait, { timeout: 15000 });
                await page.emulateMedia({ media: 'print' });
                const problems = await page.evaluate((selector) => {
                    const el = document.querySelector(selector);
                    if (!el) return ['nothing to print'];
                    const style = (node) => (node ? getComputedStyle(node) : null);
                    const found = [];
                    if (style(el).color !== 'rgb(0, 0, 0)') found.push(`text is ${style(el).color}, not black`);
                    if (style(document.body).backgroundColor !== 'rgb(255, 255, 255)') {
                        found.push(`the page is ${style(document.body).backgroundColor}, not white`);
                    }
                    return found;
                }, sheet.text);
                for (const problem of problems) failures.push(`${theme.label} ${sheet.name}: ${problem}`);
            } catch (err) {
                failures.push(`${theme.label} ${sheet.name}: ${String(err).split('\n')[0]}`);
            }
        }
        await context.close();
    }
    return failures;
}

/**
 * A stale answer is the one case that looks like a fresh look on the page, so
 * the note above the list must name the day it was kept from. There are two
 * reasons a kept answer comes back: a map source resting after a refusal, and no
 * map source in use at all (the state since Dec 11, 2026). ?stale=1 makes the
 * stand-in answer as the first, ?stale=1&nosource=1 as the second.
 */
async function checkStaleStores(browser, base) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const failures = [];
    /** One page, the words its note must open with, and the stores it must list. */
    const visit = async (url, lead) => {
        await page.goto(`${base}${url}`);
        await page.waitForSelector('.store-result', { timeout: 15000 });
        const found = await page.evaluate((lead) => {
            const notes = [...document.querySelectorAll('.section__note')].map((note) => note.textContent ?? '');
            return {
                note: notes.find((text) => text.includes(lead)) ?? '',
                notes: notes.join(' | ').trim(),
                stores: document.querySelectorAll('.store-result').length,
            };
        }, lead);
        if (!found.note) failures.push(`${url}: no note saying "${lead}" (notes: ${found.notes})`);
        else if (!/stores from .*\d/.test(found.note)) failures.push(`${url}: the note names no day: ${found.note.trim()}`);
        else if (!found.note.includes('60 days')) failures.push(`${url}: the note doesn't say how long a kept list is held: ${found.note.trim()}`);
        if (found.stores === 0) failures.push(`${url}: the kept stores are not listed`);
    };
    try {
        // A source resting after a refusal
        await visit('/h/h1/shopping?tab=stores&stale=1', 'The map is busy');
        // No map source in use at all: the answer a household sees today
        await visit('/h/h1/shopping?tab=stores&stale=1&nosource=1', 'Store lookups are off');
    } catch (err) {
        failures.push(String(err).split('\n')[0]);
    } finally {
        await context.close();
    }
    return failures;
}

async function countRequests(context, base) {
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${base}/h/h1`);
    await page.waitForSelector('.today-card', { timeout: 30000 });
    await page.waitForTimeout(1000);

    const nav = async (name, selector) => {
        await page.getByRole('link', { name, exact: true }).first().click();
        await page.waitForSelector(selector, { state: 'attached', timeout: 15000 });
        await page.waitForTimeout(600);
    };
    // A typical session: each main tab, then the kitchen's book and pantry
    for (const [name, selector] of [
        ['Shopping', '.ledger-row'],
        ['Chores', '.tabs'],
        ['Kitchen', '.kitchen-overview'],
        ['Pets', '.routine-row'],
    ]) {
        await nav(name, selector);
        await nav('Overview', '.today-card');
    }
    await nav('Kitchen', '.kitchen-overview');
    await nav('Open the recipe book', '.plate');
    await nav('Overview', '.today-card');
    await nav('Kitchen', '.kitchen-overview');
    await nav('Open the pantry', '.pantry-item');
    await nav('Overview', '.today-card');

    const counts = await page.evaluate(() => JSON.parse(document.documentElement.dataset.sampleRequests || '{}'));
    await page.close();
    return counts;
}

/**
 * The dashboard's invitation check, while its answer is still on the way: a skeleton
 * rather than the create form, since an invited person must not be offered a second
 * household even for a moment. ?slowrpc holds only that one answer.
 */
async function checkInvitationSkeleton(browser, base) {
    const problems = [];
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    try {
        await page.goto(`${base}/app?newuser=1&slowrpc=my_pending_invitations&slowrpcms=5000`);
        await page.waitForSelector('.skeleton', { state: 'visible', timeout: 15000 });
        const label = (await page.locator('.skeleton__label').textContent())?.trim();
        if (label !== 'Checking your invitations') problems.push(`the skeleton says "${label ?? ''}"`);
        if (await page.locator('#householdName').count()) problems.push('the create form is already on the page');
        await page.waitForSelector('#householdName', { state: 'visible', timeout: 20000 });
        if (await page.locator('.skeleton').count()) problems.push('the skeleton stays after the form arrives');
    } catch (err) {
        problems.push(String(err).split('\n')[0]);
    }
    await context.close();
    return problems;
}

/**
 * The account deletion dialog asks for the typed word before it can delete, and
 * nothing is submitted here: sample data has no database to delete.
 */
async function checkDeletionDialog(browser, base) {
    const problems = [];
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    try {
        await page.goto(`${base}/account?tab=account`);
        await page.waitForSelector('#confirm-delete', { state: 'attached', timeout: 15000 });

        const button = page.getByRole('button', { name: 'Delete my account', exact: true });
        if (!(await button.isDisabled())) problems.push('Delete my account is enabled before the word is typed');

        const label = await page.locator('label[for="confirm-delete"]').textContent();
        if (!label?.includes('DELETE')) problems.push('the field does not ask for DELETE');

        await page.fill('#confirm-delete', 'DELETE');
        if (!(await button.isEnabled())) problems.push('Delete my account stays disabled after DELETE');

        await page.fill('#confirm-delete', 'nothing');
        if (!(await button.isDisabled())) problems.push('Delete my account is enabled for the wrong word');
    } catch (err) {
        problems.push(String(err).split('\n')[0]);
    }
    await context.close();
    return problems;
}

/**
 * A table wider than the phone scrolls inside its own box, and a keyboard has to
 * be able to reach it and move it (Dec 12, 2026): the wrapper is a named region
 * and a Tab stop only while it overflows, and the arrow keys scroll it. The
 * garden's planting calendar has four columns of date ranges, so it is the widest
 * table on a phone (the nutrition and budget ones stack into cards there).
 */
async function checkWideTableKeyboard(browser, base) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
        await page.goto(`${base}/h/h1/budget?tab=trends`, { waitUntil: 'networkidle' });
        await settled(page);
        await page.getByRole('button', { name: 'Show as table' }).first().click();
        const wrap = page.locator('.ledger-wrap').first();
        await wrap.waitFor({ state: 'visible', timeout: 15000 });

        const shape = () =>
            wrap.evaluate((el) => ({
                overflows: el.scrollWidth > el.clientWidth + 1,
                tabIndex: el.tabIndex,
                role: el.getAttribute('role'),
                label: el.getAttribute('aria-label'),
            }));
        const fits = await shape();
        if (fits.overflows) return ['a table the app stacks already overflows at 390px, so nothing here is its own rule'];
        if (fits.tabIndex >= 0) return ['a table that fits is in the Tab order, which costs a stop on every page'];

        // Every table fits a phone now that the wide ones become cards, so one is
        // widened on purpose: what this proves is the box's own rule, not that some
        // page happens to carry a wide table today.
        await wrap.evaluate((el) => {
            const table = el.querySelector('table');
            if (table) table.style.width = '900px';
        });
        await page.waitForTimeout(400);

        const wide = await shape();
        if (!wide.overflows) return ['widening the table did not make the box scroll'];
        if (wide.tabIndex < 0) return ['the scrolling table is not a Tab stop'];
        if (wide.role !== 'region' || !wide.label) return ['the scrolling table is not a named region'];
        await wrap.focus();
        const before = await wrap.evaluate((el) => el.scrollLeft);
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(200);
        const after = await wrap.evaluate((el) => el.scrollLeft);
        if (after <= before) return [`the arrow keys left the table at ${after}px, from ${before}px`];
        return [];
    } catch (err) {
        return [`could not reach the trends table: ${String(err).split('\n')[0]}`];
    } finally {
        await page.close();
    }
}

async function main() {
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });

    const configFile = path.join(here, 'vite.config.ts');
    let server;
    if (args.has('--build')) {
        // The production build, served as-is: pages arrive as separate files, as on Vercel
        const outDir = path.resolve(here, '../../node_modules/.vite-sample/dist');
        await build({ configFile, logLevel: 'error', build: { outDir, emptyOutDir: true } });
        server = await preview({ configFile, logLevel: 'error', build: { outDir }, preview: { strictPort: true } });
    } else {
        server = await createServer({ configFile, logLevel: 'error' });
        await server.listen();
    }
    // Both kinds of server close the same way
    const stopServer = () => (server.close ? server.close() : new Promise((done) => server.httpServer.close(done)));
    const base = server.resolvedUrls.local[0].replace(/\/$/, '');

    let browser;
    let printProblems = [];
    let summaryProblems = [];
    let paletteProblems = [];
    let staleProblems = [];
    let skeletonProblems = [];
    let tableProblems = [];
    let deletionProblems = [];
    let panelProblems = [];
    let historyProblems = [];
    let shortDialogProblems = [];
    let scanDialogProblems = [];
    try {
        browser = await chromium.launch({ headless: !args.has('--headed') });
    } catch (err) {
        await stopServer();
        console.error('Could not start the browser. Install it once with: npx playwright install chromium');
        console.error(String(err).split('\n')[0]);
        process.exit(1);
    }

    try {
        const context = await browser.newContext();
        await standInLibrary(context);
        await standInWeather(context);
        await standInPlants(context);

        console.log(
            `\nPages (${PAGES.length} pages × ${WIDTHS.length} widths, plus ${EDGE_WIDTHS.length} edges on ${EDGE_PAGES.size}, sample data at ${base})`,
        );
        const failures = await checkPages(context, base);
        for (const f of failures) {
            console.log(`\n  ✗ ${f.name} (${f.width})`);
            for (const p of f.problems) console.log(`      ${p}`);
        }

        console.log(
            `\nAccessibility (${PAGES.length} pages, desktop and phone, light and dark, WCAG 2.1 A and AA)`,
        );
        const a11y = await checkAccessibility(browser, base);
        if (a11y.size === 0) console.log('  no problems found');
        for (const [id, v] of a11y) {
            console.log(`\n  ✗ ${id} (${v.impact}): ${v.help}`);
            for (const w of v.where.slice(0, 8)) console.log(`      ${w}`);
            if (v.where.length > 8) console.log(`      and ${v.where.length - 8} more`);
        }

        console.log('\nOpen panels (header invitation detail at desktop and tablet, phone menu invitation; light and dark)');
        panelProblems = await checkOpenPanels(browser, base);
        if (panelProblems.length === 0) console.log('  no problems found');
        for (const p of panelProblems) console.log(`  ✗ ${p}`);

        console.log('\nPrice history dialog (chart and table, desktop and phone, light and dark)');
        historyProblems = await checkPriceHistoryDialog(browser, base);
        if (historyProblems.length === 0) console.log('  no problems found');
        for (const p of historyProblems) console.log(`  ✗ ${p}`);

        console.log('\nGarden ZIP, Say it, Put away, Add a receipt and Rewards checkout dialogs (desktop and phone, light and dark)');
        shortDialogProblems = await checkShortDialogs(browser, base);
        if (shortDialogProblems.length === 0) console.log('  no problems found');
        for (const p of shortDialogProblems) console.log(`  ✗ ${p}`);

        console.log('\nScan to add dialog with the Open Food Facts credit (desktop and phone, light and dark)');
        scanDialogProblems = await checkScanDialog(browser, base);
        if (scanDialogProblems.length === 0) console.log('  no problems found');
        for (const p of scanDialogProblems) console.log(`  ✗ ${p}`);

        console.log('\nDashboard invitation skeleton (its answer held, then released)');
        skeletonProblems = await checkInvitationSkeleton(browser, base);
        if (skeletonProblems.length === 0) {
            console.log('  "Checking your invitations" with no create form, then the form');
        }
        for (const p of skeletonProblems) console.log(`  ✗ ${p}`);

        console.log('\nWide table by keyboard (phone width: a Tab stop the arrow keys scroll)');
        tableProblems = await checkWideTableKeyboard(browser, base);
        if (tableProblems.length === 0) console.log('  reached in the Tab order and scrolled with the arrow keys');
        for (const p of tableProblems) console.log(`  ✗ ${p}`);

        if (!ONLY || EXTRAS) {
            console.log('\nPrinted emergency card (light and dark, print media)');
            printProblems = await checkEmergencyPrint(browser, base);
            if (printProblems.length === 0) console.log('  black on white, cards whole, chrome left off');
            for (const p of printProblems) console.log(`  ✗ ${p}`);

            console.log('\nPrinted visit summary (light and dark, print media)');
            summaryProblems = await checkVisitSummaryPrint(browser, base);
            if (summaryProblems.length === 0) console.log('  black on white, alone on the page, buttons left off');
            for (const p of summaryProblems) console.log(`  ✗ ${p}`);

            console.log(
                `\nPrinted sheets in every theme (${PRINT_THEMES.length} choices: ${PRINT_PALETTES.length} palettes dark, plus light soft, light high and dark high)`,
            );
            paletteProblems = await checkPrintPalettes(browser, base);
            if (paletteProblems.length === 0) console.log('  black on white in every palette, mode and contrast');
            for (const p of paletteProblems) console.log(`  ✗ ${p}`);

            console.log('\nOur stores while the map rests and an answer was kept (stale)');
            staleProblems = await checkStaleStores(browser, base);
            if (staleProblems.length === 0) console.log('  the stores still list, with the day they were looked up');
            for (const p of staleProblems) console.log(`  ✗ ${p}`);
        }

        if (!ONLY || ONLY.includes('account')) {
            console.log('\nAccount deletion dialog (sample data, nothing submitted)');
            deletionProblems = await checkDeletionDialog(browser, base);
            if (deletionProblems.length === 0) console.log('  asks for DELETE first, then enables Delete my account');
            for (const p of deletionProblems) console.log(`  ✗ ${p}`);
        }

        if (!ONLY || EXTRAS) {
            // A fresh context, so the count starts from an empty cache like a new visit
            const counting = await browser.newContext();
            await standInLibrary(counting);
            await standInWeather(counting);
            await standInPlants(counting);
            const counts = await countRequests(counting, base);
            const total = Object.values(counts).reduce((a, b) => a + b, 0);
            console.log('\nRequests for a session (overview, each main tab, the kitchen sections, back to the overview after each)');
            console.log(`  total ${total}`);
            const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
            for (const [name, n] of sorted.slice(0, 12)) console.log(`  ${String(n).padStart(5)}  ${name}`);
            if (sorted.length > 12) console.log(`         and ${sorted.length - 12} more, each smaller`);
        }

        if (retried.length) console.log(`\nShowed only after a reload: ${retried.join(', ')}`);
        if (SHOTS) console.log(`\nScreenshots: ${SHOTS}`);
        const failed =
            failures.length +
            a11y.size +
            printProblems.length +
            summaryProblems.length +
            paletteProblems.length +
            staleProblems.length +
            deletionProblems.length +
            panelProblems.length +
            historyProblems.length +
            shortDialogProblems.length +
            scanDialogProblems.length +
            skeletonProblems.length +
            tableProblems.length;
        // Name every kind that failed: a panel problem on its own once printed
        // "0 page check(s) and 0 accessibility rule(s) failed"
        const kinds = [
            [failures.length, 'page check(s)'],
            [a11y.size, 'accessibility rule(s)'],
            [panelProblems.length, 'open-panel problem(s)'],
            [historyProblems.length, 'price-history dialog problem(s)'],
            [shortDialogProblems.length, 'short dialog problem(s)'],
            [scanDialogProblems.length, 'scan dialog problem(s)'],
            [skeletonProblems.length, 'skeleton problem(s)'],
            [tableProblems.length, 'wide-table keyboard problem(s)'],
            [printProblems.length + summaryProblems.length, 'print problem(s)'],
            [paletteProblems.length, 'print palette problem(s)'],
            [staleProblems.length, 'stale store note problem(s)'],
            [deletionProblems.length, 'dialog problem(s)'],
        ]
            .filter(([count]) => count > 0)
            .map(([count, name]) => `${count} ${name}`);
        console.log(failed ? `\n${kinds.join(', ')} failed.\n` : '\nAll page checks passed.\n');
        process.exitCode = failed ? 1 : 0;
    } finally {
        await browser.close();
        await stopServer();
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
