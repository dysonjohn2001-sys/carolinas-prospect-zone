/*
 * Draws the home-screen icons from the design tokens and saves them under
 * public/icons/. Run by hand when the icon changes:
 *
 *   PW_CHANNEL=chrome node scripts/make-icons.mjs
 *
 * The picture is the diamond with the runner on second, on a full ink square so
 * a phone can crop it to any shape (the artwork stays inside the middle 80%).
 */
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const css = fs.readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const token = (name) => {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`));
  if (!m) throw new Error('No such token: ' + name);
  return m[1];
};
const [ink, soft, paper, gold] = ['ink', 'blue-soft', 'paper', 'gold'].map(token);
const base = (x, y, fill) => `<rect x="${x - 26}" y="${y - 26}" width="52" height="52" rx="8" transform="rotate(45 ${x} ${y})" fill="${fill}" stroke="${ink}" stroke-width="12"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" fill="${ink}"/>
<path d="M256 416L416 256 256 96 96 256z" fill="${soft}" stroke="${paper}" stroke-width="14" stroke-linejoin="round"/>
${base(416, 256, ink)}${base(96, 256, paper)}${base(256, 96, paper)}
<path d="M228 400h56v22l-28 26-28-26z" fill="${paper}" stroke="${ink}" stroke-width="12" stroke-linejoin="round"/>
<circle cx="256" cy="96" r="34" fill="${gold}" stroke="${ink}" stroke-width="12"/>
</svg>`;

const out = new URL('../public/icons/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: new URL(name, out).pathname, omitBackground: false });
  await page.close();
  console.log('wrote public/icons/' + name);
}
await browser.close();
