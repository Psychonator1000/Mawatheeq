// The office's calligraphy as pictures for the screen (owner, 19 November 2026: the office's PC, an Intel graphics chip
// of 2012, slowed down drawing the vector shapes live behind every page and in the sidebar). The vector files in
// components/brand stay the source; this draws each once, large enough to stay sharp, as grey on black (the light
// parts are the calligraphy), which the stylesheets use as a luminance mask. Run after changing a vector file:
//   node scripts/build-calligraphy.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const SIZES = { 'calli-wide': [2560, 1295], 'calli-tall': [1280, 2000] };
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const [name, [w, h]] of Object.entries(SIZES)) {
    const svg = fs.readFileSync(`components/brand/${name}.svg`, 'utf8');
    const url = await page.evaluate(async ([svg, w, h]) => {
      const img = new Image();
      img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
      await img.decode();
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      return c.toDataURL('image/webp', 0.82);
    }, [svg, w, h]);
    fs.writeFileSync(`components/brand/${name}.webp`, Buffer.from(url.split(',')[1], 'base64'));
    console.log(`${name}.webp ${w}×${h}`, Math.round(fs.statSync(`components/brand/${name}.webp`).size / 1024) + ' KB');
  }
} finally { await browser.close(); }
