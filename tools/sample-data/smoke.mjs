/*
  DEVELOPMENT ONLY. Drives the app the way a person does, on sample data.

    npm run check:smoke             every step, prints a report
    npm run check:smoke -- --headed shows the browser while it runs
    npm run check:smoke -- --build  the production build, split into files as deployed

  It starts the sample server, then walks the paths that a broken route, cache
  key or form would take down: the overview, the Kitchen tab's overview (its book
  and pantry one click in), the shopping list (adding an item and opening Lists
  inside it), Our stores' off state under Kroger's own branch list, the Kitchen
  sections and their old links, the budget and its Trends tab, the long dialogs
  (and the keyboard: the skip link, a dialog taking focus and Escape giving it back),
  a recipe edit and variation, a pet routine, a chore, a home job, a reward and
  one of a crop's own varieties, a conversation, and the old /lists and /trends
  links. Each step must show its
  content and the browser must log no errors. Exits with code 1 on the first
  failure.

  This is a smoke test, not a full end-to-end run: sample data answers writes
  with a made-up row, so nothing is saved. Use it to catch a broken path, not to
  prove the database rules (npm run test:security does that).
*/
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build, createServer, preview } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const headed = process.argv.includes('--headed');
const buildMode = process.argv.includes('--build');
/**
 * How long a control gets to become clickable after a navigation. Generous on
 * purpose: CI is slow, and so is a PC that has just run the page checks, which
 * is when this step once failed at 20 seconds while nothing was wrong.
 */
const SLOW_MS = 45_000;

/** Answers the outside services the app calls, so a check never needs the internet. */
async function standIns(context) {
    await context.route('https://www.themealdb.com/**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ meals: [] }) }),
    );
    await context.route('https://api.weather.gov/**', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                properties: {
                    forecast: 'https://api.weather.gov/gridpoints/OHX/50,57/forecast',
                    relativeLocation: { properties: { city: 'Nashville', state: 'TN' } },
                    periods: [
                        { name: 'Today', startTime: `${new Date().toISOString().slice(0, 10)}T06:00:00-06:00`, isDaytime: true, temperature: 54, temperatureUnit: 'F', windSpeed: '5 mph', windDirection: 'SW', shortForecast: 'Sunny', detailedForecast: 'Sunny.', probabilityOfPrecipitation: { value: 0 } },
                        { name: 'Tonight', startTime: `${new Date().toISOString().slice(0, 10)}T18:00:00-06:00`, isDaytime: false, temperature: 34, temperatureUnit: 'F', windSpeed: '5 mph', windDirection: 'NW', shortForecast: 'Clear', detailedForecast: 'Clear.', probabilityOfPrecipitation: { value: 0 } },
                    ],
                },
            }),
        }),
    );
    await context.route('https://api.inaturalist.org/**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total_results: 0, results: [] }) }),
    );
    await context.route('https://api.gbif.org/**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) }),
    );
}

const steps = [];
/** Runs one step; a step is a name and something that throws when it fails. */
async function step(name, run) {
    steps.push(name);
    await run();
    console.log(`  ✓ ${name}`);
}

async function main() {
    const configFile = path.join(here, 'vite.config.ts');
    let server;
    if (buildMode) {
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
    try {
        browser = await chromium.launch({ headless: !headed });
    } catch (err) {
        await stopServer();
        console.error('Could not start the browser. Install it once with: npx playwright install chromium');
        console.error(String(err).split('\n')[0]);
        process.exit(1);
    }

    const problems = [];
    try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        await standIns(context);
        const page = await context.newPage();
        page.on('console', (m) => {
            if (m.type() === 'error') problems.push(m.text().slice(0, 200));
        });
        page.on('pageerror', (e) => problems.push(e.message.slice(0, 200)));

        const shown = async (selector) => {
            const found = await page.waitForSelector(selector, { state: 'attached', timeout: 20000 }).then(() => true, () => false);
            if (!found) {
                // Say where it was and what was there instead, so a failure names its cause
                const here = `${new URL(page.url()).pathname}${new URL(page.url()).search}`;
                const text = await page.locator('body').innerText().catch(() => '');
                throw new Error(`${selector} never showed on ${here}: ${text.replace(/\s+/g, ' ').trim().slice(0, 220)}`);
            }
        };
        const noErrorAlert = async () => {
            const text = await page.locator('.alert--error').first().textContent().catch(() => null);
            if (text) throw new Error(`an error was shown: ${text.trim()}`);
        };

        await step('the overview opens at /app', async () => {
            await page.goto(`${base}/app`);
            await shown('.today-card');
            await noErrorAlert();
        });

        await step('the Kitchen tab opens on its overview, with the book one click in', async () => {
            await page.goto(`${base}/h/h1/kitchen`);
            await shown('.kitchen-overview');
            // A planned meal logs straight from the card, already on its serving step
            await shown('.meals-today');
            await page.locator('.meals-today .ledger-row').first().getByRole('button', { name: 'Log food', exact: true }).click();
            await shown('.food-serve');
            await page.getByRole('button', { name: 'Close', exact: true }).click();
            await page.waitForSelector('.dialog', { state: 'detached', timeout: SLOW_MS });
            await page.getByRole('link', { name: 'Open the recipe book', exact: true }).click();
            await shown('.plate');
            await noErrorAlert();
        });

        await step('Shopping shows the list, and adding an item goes through', async () => {
            await page.getByRole('link', { name: 'Shopping', exact: true }).click();
            await shown('.ledger-row');
            await page.fill('#shopItem', 'Smoke test milk');
            await page.locator('form.shop-add').getByRole('button', { name: 'Add', exact: true }).click();
            await page.waitForFunction(() => document.querySelector('#shopItem')?.value === '');
            await noErrorAlert();
        });

        await step('Lists is its own tab inside Shopping', async () => {
            await page.getByRole('tab', { name: 'Lists', exact: true }).click();
            await shown('.list-tab');
            await noErrorAlert();
        });

        await step('Our stores finds stores near home, the list offers only followed ones, and a save is announced', async () => {
            await page.getByRole('tab', { name: 'List', exact: true }).click();
            await shown('#shopStore');
            const offered = await page.locator('#shopStore option').allTextContents();
            if (offered.includes('Food Lion')) throw new Error('The list offers Food Lion, which the household stopped following');
            if (!offered.includes('Kroger')) throw new Error(`The list doesn't offer Kroger: ${offered.join(', ')}`);

            await page.getByRole('tab', { name: 'Our stores', exact: true }).click();
            await shown('.store-result');
            // ALDI and Publix are followed in the sample already (their flyers
            // group the Weekly ad), so follow Food Lion, the one chain it lists
            // without following
            await page.fill('#storeQuery', 'food lion');
            const foodLion = page.locator('.store-result').filter({ hasText: 'Food Lion' }).first();
            await foodLion.getByRole('button', { name: 'Follow', exact: true }).click();
            await page.waitForFunction(() => /Food Lion added to your stores/.test(document.querySelector('.stores-saved')?.textContent ?? ''));
            await noErrorAlert();
        });

        await step("Our stores says lookups are off, and still lists Kroger's own branches", async () => {
            // ?nosource=1 answers as store-directory does since Dec 11, 2026: no map
            // instance is asked, so the page says so and Kroger's list stands alone
            // Drop the queries saved for offline use first: a restored copy of
            // the store list would paint over the off state this step is for
            const cdp = await context.newCDPSession(page);
            await cdp.send('Storage.clearDataForOrigin', { origin: new URL(base).origin, storageTypes: 'indexeddb' });
            await cdp.detach();
            await page.goto(`${base}/h/h1/shopping?tab=stores&nosource=1`);
            await shown('.stores-empty__title');
            const title = (await page.locator('.stores-empty__title').innerText()).trim();
            if (title !== 'Store lookups are off') throw new Error(`The stores page says "${title}" instead`);
            const branches = page.locator('.store-results .store-result').filter({ hasText: 'Kroger' });
            if ((await branches.count()) === 0) throw new Error("The off state lists no Kroger branch");
            await noErrorAlert();
        });

        await step('Deals and the Weekly ad share one search, one store filter, one Show more and one sale total', async () => {
            /** The "On sale" figure, and the total the store chips below it add up to. */
            async function saleTotals() {
                const stat = await page.locator('.stat').first().locator('.stat__value').innerText();
                const texts = await page.getByRole('group', { name: 'Store', exact: true }).getByRole('button').allInnerTexts();
                const [all, ...stores] = texts;
                const sum = stores.reduce((count, text) => count + Number(text.replace(/\D/g, '')), 0);
                return { stat: Number(stat.replace(/\D/g, '')), all: Number(all.replace(/\D/g, '')), sum };
            }

            await page.goto(`${base}/h/h1/shopping?tab=deals`);
            await shown('section[aria-labelledby="deals-flyers"]');
            const dealsTotals = await saleTotals();
            if (dealsTotals.stat !== dealsTotals.all || dealsTotals.sum !== dealsTotals.all)
                throw new Error(
                    `Deals says ${dealsTotals.stat} on sale while its chips add to ${dealsTotals.sum} (All stores ${dealsTotals.all})`,
                );
            const chips = page.getByRole('group', { name: 'Store', exact: true }).getByRole('button');
            if ((await chips.count()) < 3) throw new Error(`Deals shows ${await chips.count()} store chips`);
            await page.getByRole('button', { name: /^ALDI/ }).click();
            // The filter is in the URL before React has drawn the narrowed list
            await page.waitForFunction(
                () => document.querySelectorAll('section[aria-labelledby="deals-flyers"] .deal-place').length === 1,
            );
            const keptFlyers = await page.locator('section[aria-labelledby="deals-flyers"] .deal-place__title').allInnerTexts();
            if (!keptFlyers[0]?.startsWith('ALDI')) throw new Error(`Deals kept the flyers of ${keptFlyers.join(' | ')}`);
            await noErrorAlert();

            await page.goto(`${base}/h/h1/shopping?tab=ad`);
            await shown('.ad-card');
            // Quick look reads a few prices without leaving the shelf
            await page.getByRole('button', { name: 'Quick look', exact: true }).first().click();
            await shown('.dialog');
            if ((await page.locator('.dialog .ledger-row').count()) === 0) throw new Error('Quick look listed no prices');
            await page.keyboard.press('Escape');
            // The whole ad opens from its card, with the one Show more: the
            // card with the most rows, so there is always more to show
            const cards = page.locator('.ad-card');
            let biggest = 0;
            let mostRows = 0;
            for (let index = 0; index < (await cards.count()); index += 1) {
                const text = await cards.nth(index).innerText();
                const rows = Number(text.match(/(\d+) on sale/)?.[1] ?? 0);
                if (rows > mostRows) {
                    mostRows = rows;
                    biggest = index;
                }
            }
            await cards.nth(biggest).getByRole('button', { name: 'Open the ad', exact: true }).click();
            await shown('.ad-more .section__note');
            const pagers = await page.getByRole('button', { name: 'Show more', exact: true }).count();
            if (pagers !== 1) throw new Error(`${pagers} Show more buttons on the Weekly ad`);
            const countLine = await page.locator('.ad-more .section__note').innerText();
            if (!/Showing \d+ of \d+ on sale/.test(countLine)) throw new Error(`the count reads "${countLine}"`);
            const adTotals = await saleTotals();
            if (adTotals.stat !== adTotals.all || adTotals.sum !== adTotals.all)
                throw new Error(
                    `The Weekly ad says ${adTotals.stat} on sale while its chips add to ${adTotals.sum} (All stores ${adTotals.all})`,
                );
            await noErrorAlert();
        });

        await step('Offers put a deal on the list in one tap, and an item shows its price history', async () => {
            await page.goto(`${base}/h/h1/shopping?tab=offers`);
            await shown('.offer-row');
            // Olive oil came from a deal and is already on the list; strawberries are not
            await page.getByRole('button', { name: 'On the list: Olive oil' }).waitFor();
            await page.getByRole('button', { name: 'Add to list: Strawberries' }).click();
            await page.getByText('Strawberries is on the list at $1.99 / lb.').waitFor();
            await noErrorAlert();

            // From the list, the price editor opens the item's history, and focus comes back
            await page.goto(`${base}/h/h1/shopping`);
            await shown('.ledger-row');
            await page.getByRole('link', { name: /^Deal until/ }).first().waitFor();
            await page.getByRole('button', { name: /Price for Olive oil|Estimated price for Olive oil/ }).click();
            await page.getByRole('button', { name: 'Price history' }).click();
            const dialog = page.getByRole('dialog', { name: 'Price history: Olive oil' });
            await dialog.waitFor();
            if ((await dialog.locator('.price-chart__point').count()) !== 5) throw new Error('The chart should show the 5 accepted prices');
            await dialog.locator('.price-chart__mark', { hasText: 'Drop' }).first().waitFor();
            await dialog.getByRole('button', { name: 'Drop', exact: true }).waitFor();
            await dialog.getByText('Waiting for a look').waitFor();
            await dialog.getByRole('button', { name: '30 days' }).click();
            if (!page.url().includes('prange=30')) throw new Error('The range is not kept in the address');
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => document.activeElement?.id === 'price-button-i2');
        });

        await step("a Host takes the household out of Veldrune's totals, and an admin reviews a held price with a reason", async () => {
            await page.goto(`${base}/h/h1/manage`);
            await shown('.manage-grid');
            const counted = page.getByRole('checkbox', { name: "Count our household in Veldrune’s totals" });
            if (!(await counted.isChecked())) throw new Error('A household is counted until the Host says otherwise');
            await counted.click();
            await page.getByText('Your household is left out of price totals now').waitFor();
            if (await counted.isChecked()) throw new Error('The switch did not turn off');
            await counted.click();
            await page.getByText('Your household is counted again.').waitFor();
            await noErrorAlert();

            await page.goto(`${base}/admin/prices`);
            await shown('.admin-chart');
            await page.getByText('Groups covering fewer than 10 households are hidden.').first().waitFor();
            await page.getByRole('button', { name: 'Kroger', exact: true }).click();
            if (!page.url().includes('ustore=Kroger')) throw new Error('The store is not kept in the address');
            await page.getByRole('button', { name: 'Keep this price' }).click();
            const keep = page.getByRole('button', { name: 'Keep it' });
            if (await keep.isEnabled()) throw new Error('A review must not run without a reason');
            await page.getByPlaceholder('At least 10 characters').fill('The flyer shows this price');
            await keep.click();
            await page.getByText('Done.').waitFor();

            // The analyst views arrive as a CSV file, never as a database login
            await page.getByRole('button', { name: 'Download store and flyer offers' }).click();
            const confirmDownload = page.getByRole('button', { name: 'Download CSV' });
            if (await confirmDownload.isEnabled()) throw new Error('A download must not run without a reason');
            await page.locator('#download-offer_facts-reason').fill('Checking the offer download');
            const [file] = await Promise.all([
                page.waitForEvent('download'),
                confirmDownload.click(),
            ]);
            if (file.suggestedFilename() !== `veldrune-offer-facts-${new Date().toLocaleDateString('en-CA')}.csv`)
                throw new Error(`The download is named ${file.suggestedFilename()}`);
            await page.getByText('Saved 1 row.').waitFor();
            await noErrorAlert();
        });

        await step('Kitchen holds the recipe book, meals and pantry', async () => {
            await page.goto(`${base}/h/h1/kitchen?tab=book`);
            await shown('.plate');
            await page.getByRole('tab', { name: 'Suggested meals', exact: true }).click();
            await shown('.meals-item');
            await page.getByRole('tab', { name: 'Pantry', exact: true }).click();
            await shown('.pantry-item');
            await noErrorAlert();
        });

        await step('the old /meals and /pantry links open their Kitchen sections', async () => {
            await page.goto(`${base}/h/h1/meals`);
            await shown('.meals-item');
            if (!page.url().includes('tab=meals')) throw new Error(`meals landed on ${page.url()}`);
            await page.goto(`${base}/h/h1/pantry`);
            await shown('.pantry-item');
            if (!page.url().includes('tab=pantry')) throw new Error(`pantry landed on ${page.url()}`);
            await noErrorAlert();
        });

        await step('the food journal logs a food through search, the serving step and the save', async () => {
            await page.goto(`${base}/h/h1/health?tab=food`);
            await shown('.food-meal');
            await page.getByRole('button', { name: 'Log food', exact: true }).first().click();
            await shown('.dialog');
            await page.fill('#foodQuery', 'oats');
            const result = page.locator('.food-result').first();
            await result.waitFor({ state: 'visible', timeout: SLOW_MS });
            await result.click();
            // The serving step shows the figures before anything is written
            await shown('.food-figures');
            const label = await page.locator('.food-serve .food-figures dd').first().innerText();
            if (!/kcal$/.test(label.trim())) throw new Error(`the serving step showed \"${label}\"`);
            await page.getByRole('button', { name: /^Add to / }).click();
            // Sample writes aren't kept, so the proof is that the dialog closed cleanly
            await page.waitForSelector('.dialog', { state: 'detached', timeout: SLOW_MS });
            await noErrorAlert();
        });

        await step("a meal planned for the day is one tap away in the food log", async () => {
            await page.goto(`${base}/h/h1/health?tab=food`);
            await shown('.food-meal');
            await page.getByRole('button', { name: 'Log food', exact: true }).first().click();
            await shown('.dialog');
            await page.getByRole('tab', { name: 'Planned' }).click();
            const planned = page.locator('.food-result').first();
            await planned.waitFor({ state: 'visible', timeout: SLOW_MS });
            const name = (await planned.locator('.food-result__name').innerText()).trim();
            const meta = (await planned.locator('.food-result__meta').innerText()).trim();
            await planned.click();
            // The serving step opens on the plan's own slot, with the meal's name
            await shown('.food-figures');
            const heading = (await page.locator('.food-serve .food-subhead').innerText()).trim();
            if (heading !== name) throw new Error(`the serving step showed "${heading}" for ${name}`);
            const slot = (await page.locator('#foodMeal option:checked').innerText()).trim();
            if (!meta.startsWith(slot)) throw new Error(`a planned ${meta.split('·')[0].trim()} logged as ${slot}`);
            await page.getByRole('button', { name: /^Add to / }).click();
            await page.waitForSelector('.dialog', { state: 'detached', timeout: SLOW_MS });
            await noErrorAlert();
        });

        await step('Worth adding offers a food, says why, and logs it', async () => {
            // Still on the food page: the block reads the week's own entries
            await shown('.food-suggest');
            const first = page.locator('.food-suggest__row').first();
            const name = (await first.locator('.food-suggest__name').innerText()).trim();
            if (!name) throw new Error('a suggestion had no name');
            // Why this opens a disclosure, not a dialog
            await first.locator('summary').click();
            const reasons = await first.locator('.food-suggest__reasons li').count();
            if (reasons < 1) throw new Error(`Why this showed ${reasons} reasons`);
            await first.getByRole('button', { name: /^Add to / }).click();
            const notice = page.locator('.food-suggest__notice');
            await notice.waitFor({ state: 'visible', timeout: SLOW_MS });
            const said = (await notice.innerText()).trim();
            if (!said.includes(name)) throw new Error(`the notice said "${said}" for ${name}`);
            await noErrorAlert();
        });

        await step('a member logs their own food', async () => {
            // ?as=member signs in as Ana, a plain Member: she still writes her own journal
            await page.goto(`${base}/h/h1/health?tab=food&as=member`);
            await shown('.food-section');
            await page.getByRole('button', { name: 'Log food', exact: true }).first().click();
            await shown('.dialog');
            await page.fill('#foodQuery', 'oats');
            const result = page.locator('.food-result').first();
            await result.waitFor({ state: 'visible', timeout: SLOW_MS });
            await result.click();
            await shown('.food-figures');
            await page.getByRole('button', { name: /^Add to / }).click();
            // Sample writes aren't kept, so the proof is that the dialog closed cleanly
            await page.waitForSelector('.dialog', { state: 'detached', timeout: SLOW_MS });
            await noErrorAlert();
        });

        await step('a member adds a goal of their own', async () => {
            await page.goto(`${base}/h/h1/health?tab=goals&as=member`);
            await shown('.goal-row');
            await page.getByRole('button', { name: 'New goal', exact: true }).click();
            const title = page.locator('#goalTitle');
            await title.waitFor({ state: 'visible', timeout: SLOW_MS });
            await title.fill('Walk after lunch');
            await page.getByRole('button', { name: 'Add this goal', exact: true }).click();
            await page.waitForSelector('.dialog', { state: 'detached', timeout: SLOW_MS });
            await noErrorAlert();
        });

        await step("the admin Health card counts both people's health data", async () => {
            await page.goto(`${base}/admin`);
            const section = page
                .locator('.admin-section')
                .filter({ has: page.locator('h2.admin-section__title', { hasText: 'Health' }) });
            const stats = section.locator('.stat');
            await stats.first().waitFor({ state: 'visible', timeout: SLOW_MS });
            const read = async (label) =>
                (await stats.filter({ hasText: label }).first().locator('.stat__value').innerText()).trim();
            const tracking = await read('Tracking');
            const foods = await read('Food entries, 7 days');
            if (tracking !== '2') throw new Error(`Tracking reads ${tracking}, with two people keeping health rows`);
            if (foods !== '6') throw new Error(`Food entries read ${foods}, with six in the sample's week`);
            await noErrorAlert();
            // Back to the household, where the next step's shell links live
            await page.goto(`${base}/h/h1`);
        });

        await step('Budget still shows the month', async () => {
            await page.getByRole('link', { name: 'Budget', exact: true }).click();
            await shown('.budget-month-nav');
            await noErrorAlert();
        });

        await step('Trends is its own tab inside Budget', async () => {
            await page.getByRole('tab', { name: 'Trends', exact: true }).click();
            await shown('.chart__columns');
            await page.getByRole('tab', { name: 'Items', exact: true }).click();
            await shown('.bar-list');
            await noErrorAlert();
        });

        // A table of figures that doesn't fit a phone is a card per row: the heading
        // cell on a line of its own and every figure named, so nothing is read sideways
        await step('a table of figures is a card on a phone, not something to scroll sideways', async () => {
            await page.setViewportSize({ width: 390, height: 844 });
            await page.goto(`${base}/h/h1/health?tab=food&view=week`);
            await shown('.food-week');
            const table = page.locator('.food-week .ledger--stack').first();
            const display = await table.evaluate((el) => getComputedStyle(el).display);
            if (display !== 'block') throw new Error(`the week's table is ${display} at 390px, not stacked`);
            const rows = await table.locator('tbody tr').count();
            if (rows < 7) throw new Error(`the week shows ${rows} rows, fewer than its seven days`);
            const cell = table.locator('td[data-label="Calories"]').first();
            const name = await cell.evaluate((el) => getComputedStyle(el, '::before').content);
            if (!name.includes('Calories')) throw new Error(`a figure's column name reads ${name}`);
            const cellBox = await cell.boundingBox();
            const rowBox = await table.locator('tbody tr').first().boundingBox();
            if (!cellBox || !rowBox || cellBox.width < rowBox.width * 0.5) {
                throw new Error('the figure sits in a narrow column of a table rather than across its card');
            }
            const healthy = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            if (healthy > 0) throw new Error(`the food week runs ${healthy}px off the screen at 390`);

            // A second table, of money this time: a bill's shares, the densest card
            await page.goto(`${base}/h/h1/budget`);
            await shown('.budget-shares-table');
            const shares = page.locator('.budget-shares-table').first();
            const sharesDisplay = await shares.evaluate((el) => getComputedStyle(el).display);
            if (sharesDisplay !== 'block') throw new Error(`a bill's shares are ${sharesDisplay} at 390px, not stacked`);
            const shareRows = await shares.locator('tbody tr').count();
            if (shareRows < 2) throw new Error(`a bill lists ${shareRows} shares, not each person`);
            for (const column of ['Share', 'Paid']) {
                const cell = shares.locator(`td[data-label="${column}"]`).first();
                const name = await cell.evaluate((el) => getComputedStyle(el, '::before').content);
                if (!name.includes(column)) throw new Error(`a share's ${column} name reads ${name}`);
                const box = await cell.boundingBox();
                const line = await shares.locator('tbody tr').first().boundingBox();
                if (!box || !line || box.width < line.width * 0.5) {
                    throw new Error(`a share's ${column} sits in a column rather than across its card`);
                }
            }
            const money = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            if (money > 0) throw new Error(`the budget runs ${money}px off the screen at 390`);

            await noErrorAlert();
            await page.setViewportSize({ width: 1280, height: 900 });
        });

        await step('long dialogs keep Close in reach at the top', async () => {
            const dialogs = [
                ['/h/h1/health?tab=emergency', 'Edit'],
                ['/h/h1/health?tab=meds&meds=list', 'Add a medicine'],
                ['/h/h1/shopping?tab=spending', 'Add a receipt'],
                ['/h/h1/shopping?tab=rewards', 'Add a card'],
                ['/h/h1/plants', 'Add a houseplant'],
                ['/h/h1/kitchen/r1', 'Share'],
                ['/h/h1/garden', 'Change location'],
                ['/h/h1/shopping', 'Say it'],
                ['/h/h1/shopping', /^Put away/],
                ['/h/h1/shopping?tab=rewards', 'Show at checkout'],
            ];
            for (const [url, trigger] of dialogs) {
                await page.goto(base + url);
                const open = page.getByRole('button', { name: trigger, exact: true }).first();
                await open.waitFor({ state: 'visible', timeout: 20000 }).catch(() => null);
                if ((await open.count()) === 0) throw new Error(`${url}: no "${trigger}" button`);
                await open.click();
                const dialog = page.locator('[role="dialog"]');
                await dialog.waitFor({ state: 'visible' });
                const box = await dialog.getByRole('button', { name: 'Close', exact: true }).boundingBox();
                const height = page.viewportSize()?.height ?? 0;
                if (!box || box.y < 0 || box.y + box.height > height) throw new Error(`${url}: Close is not on screen`);
                if ((await dialog.evaluate((el) => el.scrollTop)) !== 0) throw new Error(`${url}: the dialog opened scrolled`);
                await dialog.getByRole('button', { name: 'Close', exact: true }).click();
                await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
            }
        });

        await step('the keyboard starts at Skip to content, which moves focus to the page', async () => {
            await page.goto(`${base}/h/h1`);
            await shown('.today-card');
            await page.keyboard.press('Tab');
            const first = await page.evaluate(() => ({
                className: String(document.activeElement?.className ?? ''),
                text: document.activeElement?.textContent?.trim() ?? '',
            }));
            if (!first.className.includes('skip-link')) {
                throw new Error(`the first Tab went to "${first.text || 'nothing'}"`);
            }
            await page.keyboard.press('Enter');
            await page
                .waitForFunction(() => document.activeElement?.id === 'main', null, { timeout: 5000 })
                .catch(() => {
                    throw new Error('Skip to content did not move focus to #main');
                });
        });

        await step('a dialog takes focus, and Escape gives it back', async () => {
            await page.goto(`${base}/h/h1/shopping?tab=spending`);
            const open = page.getByRole('button', { name: 'Add a receipt', exact: true }).first();
            // A click waits for the button itself: the spending tab is still loading
            // its data, and a fixed wait would fail before anything was wrong
            await open.click({ timeout: SLOW_MS }).catch(() => {
                throw new Error(`Add a receipt never became clickable on ${new URL(page.url()).pathname}`);
            });
            await page.locator('[role="dialog"]').waitFor({ state: 'visible' });
            const inside = await page.evaluate(() => {
                const el = document.querySelector('[role="dialog"]');
                return Boolean(el && el.contains(document.activeElement));
            });
            if (!inside) throw new Error('focus stayed outside the dialog');
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), null, { timeout: 5000 });
            await page
                .waitForFunction(
                    () => document.activeElement?.textContent?.trim().startsWith('Add a receipt'),
                    null,
                    { timeout: 5000 },
                )
                .catch(() => {
                    throw new Error('focus did not return to the button that opened the dialog');
                });
        });

        await step('a recipe can be edited and saved as a variation', async () => {
            await page.goto(`${base}/h/h1/kitchen/r1`);
            await shown('.folio');
            await page.getByRole('button', { name: 'Edit recipe', exact: true }).click();
            await shown('.recipe-form');
            await page.fill('#recipeTitle', 'Braised Short Ribs, smoke test');
            await page.getByRole('button', { name: 'Save changes', exact: true }).click();
            await page.locator('.recipe-form').waitFor({ state: 'detached' });
            await shown('.alert--success');

            await page.getByRole('button', { name: 'Make a variation', exact: true }).click();
            await shown('.recipe-form');
            await page.getByRole('button', { name: 'Save as a new recipe', exact: true }).click();
            await page.waitForFunction(() => location.pathname.endsWith('/kitchen/r5'), null, { timeout: 20000 });
            await shown('.folio');
            await noErrorAlert();
        });

        await step('a pet routine can be edited and saved', async () => {
            await page.goto(`${base}/h/h1/pets?tab=routines`);
            await shown('.ledger-row');
            const row = page.locator('.ledger-row', { hasText: 'Breakfast' }).first();
            await row.getByRole('button', { name: 'Edit', exact: true }).click();
            await shown('#routineTitle');
            await page.fill('#routineTitle', 'Breakfast, smoke test');
            await page.getByRole('button', { name: 'Save changes', exact: true }).click();
            await page.locator('#routineTitle').waitFor({ state: 'detached', timeout: 20000 });
            await shown('.alert--success');
            await noErrorAlert();
        });

        await step('a chore can be edited and saved', async () => {
            await page.goto(`${base}/h/h1/chores?tab=list`);
            await shown('.ledger-row');
            // The library above also lists "Wash dishes", so look in the list section
            const ownList = page.locator('.section', { has: page.getByRole('heading', { name: 'On your list' }) });
            const row = ownList.locator('.ledger-row', { hasText: 'Wash dishes' }).first();
            await row.getByRole('button', { name: 'Edit', exact: true }).click();
            await shown('#choreTitle');
            await page.fill('#choreTitle', 'Wash dishes, smoke test');
            await page.getByRole('button', { name: 'Save changes', exact: true }).click();
            await page.locator('#choreTitle').waitFor({ state: 'detached', timeout: 20000 });
            await shown('.alert--success');
            await noErrorAlert();
        });

        await step('a home job can be added', async () => {
            await page.goto(`${base}/h/h1/chores?tab=home`);
            await shown('.home-job');
            await page.getByRole('button', { name: 'Add a home job', exact: true }).click();
            const dialog = page.locator('[role="dialog"]');
            await dialog.waitFor({ state: 'visible' });
            await page.fill('#homeTitle', 'Gutter guards, smoke test');
            await page.fill('#homeDue', '2027-01-15');
            await dialog.getByRole('button', { name: 'Add', exact: true }).click();
            await dialog.waitFor({ state: 'detached', timeout: 20000 });
            await shown('.alert--success');
            await noErrorAlert();
        });

        await step('a reward can be added', async () => {
            await page.goto(`${base}/h/h1/chores?tab=allowance`);
            await shown('#rewardTitle');
            await page.fill('#rewardTitle', 'Ice cream trip, smoke test');
            await page.fill('#rewardCost', '5');
            await page.getByRole('button', { name: 'Add reward', exact: true }).click();
            await page.waitForFunction(() => document.querySelector('#rewardTitle')?.value === '');
            await noErrorAlert();
        });

        await step("a crop's own variety can be added", async () => {
            await page.goto(`${base}/h/h1/garden/tomato`);
            await shown('.own-varieties');
            await page.fill('#ownVarietyName', 'Brandywine, smoke test');
            await page.fill('#ownVarietyNotes', 'From the seed swap');
            await page.locator('.own-varieties').getByRole('button', { name: 'Add', exact: true }).click();
            // The form clears its name only once the save came back
            await page.waitForFunction(() => document.querySelector('#ownVarietyName')?.value === '', null, { timeout: 20000 });
            // No noErrorAlert here: the tomato page's own pet warning is an alert too
        });

        await step('a conversation opens and a message can be sent', async () => {
            await page.goto(`${base}/messages/cv1`);
            await shown('.bubble');
            const box = page.locator('.thread__input');
            await box.fill('Smoke test hello');
            await box.press('Enter');
            await page.waitForFunction(() => document.querySelector('.thread__input')?.value === '');
            await noErrorAlert();
        });

        await step('the account deletion dialog asks for DELETE and never submits', async () => {
            await page.goto(`${base}/account?tab=account`);
            await shown('#confirm-delete');
            const button = page.getByRole('button', { name: 'Delete my account', exact: true });
            if (!(await button.isDisabled())) throw new Error('Delete my account is enabled before the word is typed');
            await page.fill('#confirm-delete', 'DELETE');
            if (!(await button.isEnabled())) throw new Error('Delete my account stays disabled after DELETE');
            await page.fill('#confirm-delete', '');
            await noErrorAlert();
        });

        await step('an admin finds Admin in the header alone; others get no link and a polite no', async () => {
            await page.goto(`${base}/h/h1`);
            await shown('.today-card');
            const header = page.locator('.app-header').getByRole('link', { name: 'Admin', exact: true });
            if (!(await header.isVisible())) throw new Error('No Admin link in the header for an admin');
            if ((await page.locator('main').getByRole('link', { name: /^Admin/ }).count()) > 0)
                throw new Error('The household still links to the admin dashboard outside the header');
            await header.click();
            await shown('.admin-chart');
            if ((await page.locator('.admin-chart .recharts-surface').count()) < 3)
                throw new Error('The overview charts did not draw');

            // The account actions (admin_accounts_phase14)
            await page.goto(`${base}/admin/users`);
            await shown('.admin-card');
            if ((await page.getByRole('button', { name: 'Delete account…' }).count()) === 0)
                throw new Error('The user card has no delete action');
            if ((await page.getByRole('button', { name: 'Timeline' }).count()) === 0)
                throw new Error('The user card has no timeline');

            // Households are search-first (stage3b_admin_gaps): counts by group, and no
            // household is listed until someone searches for it
            await page.goto(`${base}/admin/households`);
            await shown('.admin-summary');
            if ((await page.locator('.admin-card').count()) > 0)
                throw new Error('The households page lists households before a search');
            await page.getByLabel('Search').fill('Hollis');
            await shown('.admin-card');
            await page.getByRole('button', { name: 'People and roles' }).first().click();
            await page.waitForSelector('.admin-subsection');
            await page.getByText('Pending invitations').waitFor({ timeout: 10000 });
            await page.getByText('Role permissions').waitFor({ timeout: 10000 });

            // A fresh browser: the app keeps finished queries on the device for the same person,
            // so this one would otherwise start from the admin answer above
            const other = await browser.newContext({ viewport: { width: 1280, height: 900 } });
            try {
                await standIns(other);
                const visitor = await other.newPage();
                visitor.on('pageerror', (e) => problems.push(e.message.slice(0, 200)));
                await visitor.goto(`${base}/h/h1?notadmin=1`);
                await visitor.waitForSelector('.today-card', { timeout: 20000 });
                // Give the admin question time to come back before saying there's no link
                await visitor.waitForLoadState('networkidle');
                if ((await visitor.getByRole('link', { name: /^Admin/ }).count()) > 0) throw new Error('A non-admin sees an Admin link');
                await visitor.goto(`${base}/admin?notadmin=1`);
                await visitor.waitForSelector('.admin-denied', { timeout: 20000 });
            } finally {
                await other.close();
            }
        });

        await step('the old /lists link opens the Shopping tab', async () => {
            await page.goto(`${base}/h/h1/lists`);
            await shown('.list-tab');
        });

        await step('the old /trends link opens the Budget tab', async () => {
            await page.goto(`${base}/h/h1/trends?tab=items`);
            await shown('.bar-list');
        });

        await step('an invitation is named and counted in the header, and the create form waits behind it', async () => {
            await page.goto(`${base}/app?newuser=1&invited=1`);
            await shown('.household-switcher__invite');
            const named = await page.locator('.household-switcher__invite').allInnerTexts();
            if (named.length !== 2) throw new Error(`the switcher named ${named.length} invitation(s)`);
            if (!named.join(' ').includes('Lake House')) {
                throw new Error(`the switcher read "${named.join(' | ')}"`);
            }
            const badge = (await page.locator('.app-header__invite .unread-badge').innerText()).trim();
            if (badge !== '2') throw new Error(`the header counted "${badge}"`);
            if (await page.locator('#householdName').count()) {
                throw new Error('the create form was open while an invitation waited');
            }
            await page.getByRole('button', { name: 'Start a household of your own' }).click();
            await shown('#householdName');
            await page.getByRole('button', { name: 'Hide it for now' }).click();
            await page
                .getByRole('button', { name: 'Start a household of your own' })
                .waitFor({ state: 'visible', timeout: 5000 });
            if (await page.locator('#householdName').count()) throw new Error('the create form stayed open');
            // Accepting happens as the usual sample person, who has a household to
            // open: an account in no household has none for the sample to serve
            await page.goto(`${base}/app?invited=1`);
            await shown('.invitations-block');
            await page
                .getByRole('button', { name: 'Accept the invitation to Lake House' })
                .click();
            await shown('.today-card');
            if (await page.locator('.app-header__invite').count()) {
                throw new Error('the invitation was still counted after accepting');
            }
            await noErrorAlert();
        });

        // The two panels that only exist while open: the header's invitation detail
        // (hover, keyboard, and closing) and the phone menu's invitation block
        await step('the header panel opens on hover and by keyboard, and the phone menu lists the invitations', async () => {
            await page.goto(`${base}/app?newuser=1&invited=1`);
            await shown('.app-header__invite');

            await page.locator('.app-header__invite').hover();
            await shown('.invite-detail');
            const panel = (await page.locator('.invite-detail').innerText()).replace(/\n/g, ' ');
            for (const expected of [
                'Lake House',
                'Cedar Cottage',
                'Joining as Member, invited by Ana',
                'Joining as Member, invited by Joan Hollis',
            ]) {
                if (!panel.includes(expected)) throw new Error(`the header panel didn't show "${expected}"`);
            }
            if (!(await page.getByRole('button', { name: 'Accept the invitation to Cedar Cottage' }).count())) {
                throw new Error('the header panel offered no Accept');
            }

            // Leaving closes it
            await page.mouse.move(20, 600);
            await page
                .waitForFunction(() => !document.querySelector('.invite-detail'), null, { timeout: 5000 })
                .catch(() => {
                    throw new Error('the header panel stayed open after the pointer left');
                });

            // The keyboard reaches it too, and Escape dismisses it
            await page.locator('.app-header__invite').focus();
            await page.keyboard.press('Enter');
            await shown('.invite-detail');
            await page.keyboard.press('Escape');
            await page
                .waitForFunction(() => !document.querySelector('.invite-detail'), null, { timeout: 5000 })
                .catch(() => {
                    throw new Error('Escape did not close the header panel');
                });

            // The phone menu carries the same block, actions and all
            await page.setViewportSize({ width: 390, height: 844 });
            await page.locator('.header-menu__button').click();
            await shown('.header-menu__invites');
            const menu = await page.locator('.header-menu__invites').innerText();
            for (const expected of ['Lake House', 'Cedar Cottage', 'invited by Joan Hollis', 'Decline', 'Accept']) {
                if (!menu.includes(expected)) throw new Error(`the menu block didn't show "${expected}"`);
            }
            await page.keyboard.press('Escape');
            await page.setViewportSize({ width: 1280, height: 900 });
            await noErrorAlert();
        });

        // From 660px the header carries the invitation as a round envelope with its
        // count, its words left to screen readers, and the household's name whole
        await step('the tablet header carries the invitation as a round icon and opens it', async () => {
            await page.setViewportSize({ width: 768, height: 1024 });
            await page.goto(`${base}/app?invited=1`);
            await shown('.app-header__invite');
            const box = await page.locator('.app-header__invite').boundingBox();
            if (!box || box.width < 44 || box.height < 44) {
                throw new Error(`the tablet envelope measured ${box?.width}×${box?.height}`);
            }
            const label = await page.locator('.app-header__invite .app-header__label').boundingBox();
            if (label && label.width > 2) throw new Error('the envelope kept its words at tablet width');
            const sideways = await page.evaluate(
                () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            if (sideways > 0) throw new Error(`the header runs ${sideways}px off the screen at 768`);

            await page.locator('.app-header__invite').click();
            await shown('.invite-detail');
            if (!(await page.getByRole('button', { name: 'Accept the invitation to Cedar Cottage' }).count())) {
                throw new Error('the tablet panel offered no Accept');
            }
            await page.keyboard.press('Escape');
            await page.setViewportSize({ width: 1280, height: 900 });
            await noErrorAlert();
        });

        await step('a new account meets the welcome screen and creates its first household', async () => {
            // ?newuser=1 answers as someone in no household yet (see the stand-in)
            await page.goto(`${base}/app?newuser=1`);
            await shown('#householdName');
            await page.fill('#householdName', 'The Maple Street House');
            await page.getByRole('button', { name: 'Create household', exact: true }).click();
            await shown('.today-card');
            await noErrorAlert();
        });

        // After the new-account step: creating a household leaves one chosen, and /app
        // with ?newuser=1 would then open it instead of the welcome screen
        await step('a household can be started from the New household page', async () => {
            await page.goto(`${base}/new-household`);
            await shown('#householdName');
            await page.fill('#householdName', 'The Cedar House, smoke test');
            await page.getByRole('button', { name: 'Create household', exact: true }).click();
            await shown('.today-card');
            await noErrorAlert();
        });

        await step('nothing logged an error', async () => {
            if (problems.length) throw new Error(problems.join(' | '));
        });

        console.log(`\nAll ${steps.length} smoke steps passed.\n`);
    } catch (err) {
        console.error(`\n✗ ${steps[steps.length - 1]}: ${String(err).split('\n')[0]}\n`);
        if (problems.length) console.error(`Console errors: ${problems.join(' | ')}\n`);
        process.exitCode = 1;
    } finally {
        await browser.close();
        await stopServer();
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
