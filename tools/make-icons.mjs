/*
  DEVELOPMENT ONLY. Makes the home screen icons in public/icons from public/veldrune-logo.png.
  Run again if the logo changes:  node tools/make-icons.mjs
  Uses the Chromium that check:pages uses (npx playwright install chromium, once).
*/
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const logo = readFileSync(path.join(root, 'public/veldrune-logo.png')).toString('base64');
const out = path.join(root, 'public/icons');
mkdirSync(out, { recursive: true });
// The whole dragon. The logo (Dec 2, 2026) is the dragon alone on a transparent
// background, 1526 x 1009; this is the box its pixels fill.
const CROP = { x: 8, y: 8, w: 1510, h: 993 };
const ICONS = [
    // name, size, how wide the dragon is as a share of the icon
    ['icon-192.png', 192, 0.94],
    ['icon-512.png', 512, 0.94],
    // Maskable: phones crop these into circles; the wing tips must stay inside the middle 80%
    ['icon-maskable-512.png', 512, 0.66],
    // iOS rounds the corners itself and shows no transparency
    ['apple-touch-icon.png', 180, 0.9],
];

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<canvas id="c"></canvas>');
for (const [name, size, share] of ICONS) {
    const data = await page.evaluate(async ({ logo, size, share, CROP }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${logo}`;
        await img.decode();
        const c = document.getElementById('c');
        c.width = size; c.height = size;
        const g = c.getContext('2d');
        // Parchment, like the app (and the manifest's background), a little deeper at the edges
        const bg = g.createRadialGradient(size / 2, size * 0.45, size * 0.05, size / 2, size / 2, size * 0.75);
        bg.addColorStop(0, '#fbf6e9');
        bg.addColorStop(1, '#e8dcbc');
        g.fillStyle = bg;
        g.fillRect(0, 0, size, size);
        // The dragon, centred; its own transparency shows the parchment around it
        const w = size * share, h = (w * CROP.h) / CROP.w;
        const x = (size - w) / 2, y = (size - h) / 2;
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, CROP.x, CROP.y, CROP.w, CROP.h, x, y, w, h);
        return c.toDataURL('image/png');
    }, { logo, size, share, CROP });
    writeFileSync(`${out}/${name}`, Buffer.from(data.split(',')[1], 'base64'));
    console.log(name, size);
}
await browser.close();
