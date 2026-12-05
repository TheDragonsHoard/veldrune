/*
  DEVELOPMENT ONLY. Opens the real app in Chrome for a check, with one saved
  profile, so a sign-in survives between runs:

    import { openApp, APP_BASE } from './browser.mjs';
    const context = await openApp();

  The profile lives in %LOCALAPPDATA%\Veldrune\browser-profile (or APP_PROFILE),
  outside the repo, and holds the Supabase session. Don't delete it: a fresh
  profile means signing in with Google again, and Google refuses automated
  browsers unless the automation signals are hidden, which openApp does.
*/
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

export const APP_BASE = process.env.APP_BASE ?? 'http://localhost:5173';
export const PROFILE =
    process.env.APP_PROFILE ?? path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), 'Veldrune', 'browser-profile');

/** Launches the saved profile as a visible Chrome window with automation hidden. */
export async function openApp(options = {}) {
    const context = await chromium.launchPersistentContext(PROFILE, {
        headless: false,
        channel: 'chrome',
        viewport: { width: 1400, height: 950 },
        ignoreDefaultArgs: ['--enable-automation'],
        args: ['--disable-blink-features=AutomationControlled'],
        ...options,
    });
    await context.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => false });
    });
    return context;
}

/** The signed-in household id, from any open page of the app. */
export async function householdId(context, page) {
    for (const p of context.pages()) {
        const m = p.url().match(/\/h\/([0-9a-f-]{36})/i);
        if (m) return m[1];
    }
    try {
        const links = await page.locator('a[href^="/h/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
        return [...new Set(links.map((h) => h?.match(/^\/h\/([0-9a-f-]{36})/)?.[1]).filter(Boolean))][0] ?? null;
    } catch {
        return null;
    }
}
