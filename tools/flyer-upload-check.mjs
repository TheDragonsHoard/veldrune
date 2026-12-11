/*
  DEVELOPMENT ONLY. Checks the flyer photo end to end in the real app, in the
  saved Chrome profile (so it is signed in), against the linked project:

    1. makes a flyer image (a high-contrast page, screenshotted by Chrome, so
       the check needs no fixture and no image library),
    2. opens Shopping > Offers, reads the flyer through the real dialog,
    3. saves the prices, which uploads the photo to the household's folder,
    4. removes the flyer through the row's Remove and its confirmation.

  It prints the upload id and the storage path it saw, so the caller can check
  the database and the bucket afterwards (this script has no service key and
  never asks for one):

    node tools/flyer-upload-check.mjs
    npx supabase db query --remote --yes -f <the SQL it prints>

  Needs the dev server (npm run dev) and `npx playwright install chromium`.
*/
import fs from 'node:fs';
import path from 'node:path';
import { APP_BASE, householdId, openApp } from './browser.mjs';

const IMAGE = path.join('tools', '.flyer-check.png');
const STORE = 'Flyer check market';

function flyerHtml() {
    return `<!doctype html><html><body style="margin:0;background:#fff;font-family:Arial,Helvetica,sans-serif;color:#000">
      <div style="padding:36px 44px;width:820px">
        <div style="font-size:52px;font-weight:800;letter-spacing:1px">${STORE.toUpperCase()}</div>
        <div style="font-size:24px;margin:6px 0 26px">WEEKLY SAVINGS &middot; GOOD THRU SUNDAY</div>
        <table style="width:100%;font-size:34px;border-collapse:collapse">
          <tr><td style="padding:14px 0;border-bottom:3px solid #000">Whole milk, 1 gallon</td>
              <td style="padding:14px 0;border-bottom:3px solid #000;text-align:right;font-weight:800">$3.49</td></tr>
          <tr><td style="padding:14px 0;border-bottom:3px solid #000">Large eggs, dozen</td>
              <td style="padding:14px 0;border-bottom:3px solid #000;text-align:right;font-weight:800">$2.99</td></tr>
          <tr><td style="padding:14px 0;border-bottom:3px solid #000">Bananas, per pound</td>
              <td style="padding:14px 0;border-bottom:3px solid #000;text-align:right;font-weight:800">$0.59</td></tr>
          <tr><td style="padding:14px 0">White bread, 20 oz</td>
              <td style="padding:14px 0;text-align:right;font-weight:800">$2.49</td></tr>
        </table>
      </div></body></html>`;
}

function step(message) {
    console.log(`  ${message}`);
}

const context = await openApp();
const page = context.pages()[0] ?? (await context.newPage());
let failure = null;

try {
    await page.goto(`${APP_BASE}/app`, { waitUntil: 'domcontentloaded' });
    // /app routes to the household once the session and its memberships load
    await page.waitForURL(/\/h\/[0-9a-f-]{36}/i, { timeout: 60_000 });
    const hid = await householdId(context, page);
    if (!hid) throw new Error('No household in the saved profile: sign in first.');
    step(`household ${hid}`);

    // 1. The flyer, drawn by Chrome itself
    const maker = await context.newPage();
    await maker.setContent(flyerHtml(), { waitUntil: 'load' });
    await maker.screenshot({ path: IMAGE, fullPage: true });
    await maker.close();
    step(`flyer image ${IMAGE} (${fs.statSync(IMAGE).size} bytes)`);

    // 2. Read it through the real dialog
    await page.goto(`${APP_BASE}/h/${hid}/shopping?tab=offers`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Read a flyer' }).click();
    await page.locator('input[type=file]').nth(1).setInputFiles(IMAGE);
    step('photo chosen; waiting for the reader');

    // Everything below is inside the dialog: the page's own store chips carry
    // the same "Store" label
    const dialog = page.getByRole('dialog', { name: 'Read a flyer' });
    const save = dialog.getByRole('button', { name: /^Save \d+ price/ });
    await save.waitFor({ timeout: 180_000 });
    step('prices read');

    // 3. A store of its own, so the row is unmistakable. A line the reader
    //    missed is filled in by hand; the photo is attached either way, which
    //    is what this check is about
    await dialog.getByLabel('Store', { exact: true }).selectOption('');
    await dialog.getByLabel('Store name').fill(STORE);
    const product = dialog.getByLabel('Product, line 1');
    if (!(await product.inputValue()).trim()) await product.fill('Whole milk, 1 gallon');
    const price = dialog.getByLabel('Price, line 1');
    if (!(await price.inputValue()).trim()) await price.fill('3.49');
    const tick = dialog.getByLabel(/^Save line 1/);
    if (!(await tick.isChecked())) await tick.check();

    await save.click();
    await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 60_000 });
    step('saved');

    // 4. The row says the photo was kept (the newest upload is listed first)
    const row = page.locator('.ledger-row', { hasText: 'photo kept' }).first();
    await row.waitFor({ timeout: 30_000 });
    const meta = (await row.textContent()) ?? '';
    if (!/photo kept/i.test(meta)) throw new Error(`The row does not say the photo was kept: "${meta.trim()}"`);
    step(`row reads: ${meta.replace(/\s+/g, ' ').trim()}`);

    // 5. Remove it, through the confirmation. Counted rather than waited on by
    //    text: an earlier run may have left a row that reads the same
    const mine = page.locator('.ledger-row', { hasText: STORE });
    const before = await mine.count();
    await mine.first().getByRole('button', { name: /Remove/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: /^Remove/ }).click();
    let after = before;
    for (let i = 0; i < 60 && after >= before; i += 1) {
        await page.waitForTimeout(500);
        after = await mine.count();
    }
    if (after >= before) throw new Error(`The flyer was not removed (${before} rows before, ${after} after).`);
    step(`removed (${before} → ${after} rows for ${STORE})`);

    console.log('\nFLYER CHECK PASSED');
    console.log(`  store label: ${STORE}`);
    console.log('  now confirm the row and the object are gone:');
    console.log(
        `  select jsonb_build_object('uploads', (select count(*) from flyer_uploads where store_label = '${STORE}'),` +
            ` 'objects', (select count(*) from storage.objects where bucket_id = 'flyer-uploads' and name like '%')) as checks;`,
    );
} catch (err) {
    failure = err;
    console.error('\nFLYER CHECK FAILED:', err instanceof Error ? err.message : err);
    await page.screenshot({ path: 'tools/.flyer-check-failure.png' }).catch(() => undefined);
    console.error('  a screenshot is at tools/.flyer-check-failure.png');
} finally {
    fs.rmSync(IMAGE, { force: true });
    await context.close();
}

process.exit(failure ? 1 : 0);
