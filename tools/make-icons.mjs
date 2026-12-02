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
// The dragon and its wings, without the wordmark below
const CROP = { x: 340, y: 10, w: 860, h: 590 };
const ICONS = [
    // name, size, how wide the dragon is as a share of the icon
    ['icon-192.png', 192, 1.02],
    ['icon-512.png', 512, 1.02],
    // Maskable: phones crop these into circles and squircles; keep it inside the middle 80%
    ['icon-maskable-512.png', 512, 0.84],
    // iOS rounds the corners itself and shows no transparency
    ['apple-touch-icon.png', 180, 0.96],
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
        // Background in the logo's own olive-gold, darker at the edges
        const bg = g.createRadialGradient(size / 2, size * 0.45, size * 0.05, size / 2, size / 2, size * 0.75);
        bg.addColorStop(0, '#7a6c43');
        bg.addColorStop(1, '#1e2216');
        g.fillStyle = bg;
        g.fillRect(0, 0, size, size);
        // The crop, feathered at its edges so it melts into the background
        const w = size * share, h = (w * CROP.h) / CROP.w;
        const x = (size - w) / 2, y = (size - h) / 2;
        const layer = document.createElement('canvas');
        layer.width = size; layer.height = size;
        const l = layer.getContext('2d');
        l.imageSmoothingQuality = 'high';
        l.drawImage(img, CROP.x, CROP.y, CROP.w, CROP.h, x, y, w, h);
        l.globalCompositeOperation = 'destination-in';
        const fade = l.createRadialGradient(size / 2, size / 2, Math.min(w, h) * 0.36, size / 2, size / 2, w * 0.52);
        fade.addColorStop(0, 'rgba(0,0,0,1)');
        fade.addColorStop(1, 'rgba(0,0,0,0)');
        l.fillStyle = fade;
        l.fillRect(0, 0, size, size);
        g.drawImage(layer, 0, 0);
        return c.toDataURL('image/png');
    }, { logo, size, share, CROP });
    writeFileSync(`${out}/${name}`, Buffer.from(data.split(',')[1], 'base64'));
    console.log(name, size);
}
await browser.close();
