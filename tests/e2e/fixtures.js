import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/* Optional script injected before the page loads, for pointing the suite at another host. */
const INIT = process.env.CPZ_INIT_SCRIPT;

/* True when the suite runs against the pre-split page (local parity run only). */
export const LEGACY = !!process.env.CPZ_LEGACY;

export const CLIP = path.join(here, '..', 'fixtures', 'swing.webm');

export const test = base.extend({
  /* seeded: true lets the app load its example data, as a first-time visitor would. */
  seeded: [false, { option: true }],
  page: async ({ page, seeded }, use) => {
    if (INIT) await page.addInitScript({ content: fs.readFileSync(INIT, 'utf8') });
    if (!seeded) {
      await page.addInitScript(() => {
        try {
          if (localStorage.getItem('cpz-demo-db') === null) localStorage.setItem('cpz-demo-db', '{}');
        } catch {
          /* storage blocked: the app falls back to memory */
        }
      });
    }
    await use(page);
  },
});

export { expect };

export async function openApp(page) {
  await page.goto('./');
  await expect(page.locator('#sync')).toHaveText('All saved');
}

export const sheet = (page) => page.locator('.sheet').last();
export const toast = (page) => page.locator('#toast');
export const tab = (page, name) => page.locator(`#nav [data-v="${name}"]`);
export const chip = (scope, group, label) =>
  scope.locator(`[data-chips="${group}"]`).getByRole('button', { name: String(label), exact: true });
export const stat = (page, i) => page.locator('#vb .stats').first().locator('.stat').nth(i);

/* Log a finished session from the Home tab. */
export async function quickLog(page, { cat = 'Hitting', minutes = 30, note = '' } = {}) {
  await page.getByRole('button', { name: 'Log a workout', exact: true }).first().click();
  const s = sheet(page);
  await chip(s, 'cats', cat).click();
  await chip(s, 'dur', minutes).click();
  if (note) await s.locator('[name=notes]').fill(note);
  await s.getByRole('button', { name: 'Save', exact: true }).click();
}
