import { test, expect } from '@playwright/test';

/*
 * The privacy page and the terms of service: two plain pages in the Diamond
 * design. No script, no outside request, readable on a phone, and each one
 * links to the other and back to the app.
 */
const PAGES = [
  { file: 'privacy', title: 'Privacy', other: 'Terms of service', says: ['Google', 'Cloudflare', 'first name and last initial', 'never sell', 'deleted within 30 days', 'do not sign in'] },
  { file: 'service', title: 'Terms of service', other: 'Privacy', says: ['invited by the head coach', 'not medical advice', 'see a doctor', 'AI coaching aid', 'as it is'] },
];

for (const p of PAGES) {
  test.describe(p.title, () => {
    test('opens at its short address and at its file name', async ({ page }) => {
      for (const address of ['./' + p.file, './' + p.file + '.html']) {
        const res = await page.goto(address);
        expect(res.status(), address).toBe(200);
        await expect(page.locator('h1')).toHaveText(p.title);
      }
      await expect(page).toHaveTitle(p.title + ' · Carolinas Prospect Zone');
    });

    test('says what it has to, with a date', async ({ page }) => {
      await page.goto('./' + p.file);
      const text = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
      for (const phrase of p.says) expect(text, phrase).toContain(phrase);
      await expect(page.locator('main')).toContainText(/Last updated: [A-Z][a-z]+ \d{1,2}, 20\d\d/);
      expect(text).not.toMatch(/lorem|todo|tbd|\[.*\]/i);
    });

    test('makes no request outside its own origin and runs no script', async ({ page, baseURL }) => {
      const origin = new URL(baseURL).origin;
      const outside = [];
      const errors = [];
      page.on('request', (r) => {
        const u = r.url();
        if (!u.startsWith(origin) && !u.startsWith('data:')) outside.push(u);
      });
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      await page.goto('./' + p.file);
      await page.waitForLoadState('networkidle');
      expect(outside).toEqual([]);
      expect(errors).toEqual([]);
      await expect(page.locator('script')).toHaveCount(0);
    });

    test('follows the Diamond design on a phone', async ({ page }) => {
      await page.goto('./' + p.file);
      const look = await page.evaluate(() => {
        const css = (el) => getComputedStyle(el);
        const h1 = document.querySelector('h1');
        const para = document.querySelector('main p');
        const card = document.querySelector('.cz-card');
        return {
          page: css(document.body).backgroundColor,
          card: css(card).backgroundColor,
          h1: css(h1).color,
          h1Font: css(h1).fontFamily,
          text: css(para).color,
          textFont: css(para).fontFamily,
          textSize: parseFloat(css(para).fontSize),
          smallest: Math.min(...[...document.querySelectorAll('body *')].filter((e) => e.textContent.trim() && !e.children.length).map((e) => parseFloat(css(e).fontSize))),
          fits: document.documentElement.scrollWidth <= window.innerWidth,
          headings: [...document.querySelectorAll('h2')].length,
        };
      });
      expect(look.page).toBe('rgb(232, 242, 250)');
      expect(look.card).toBe('rgb(255, 255, 255)');
      expect(look.h1).toBe('rgb(19, 41, 75)');
      expect(look.h1Font).toContain('Fredoka');
      expect(look.text).toBe('rgb(19, 41, 75)');
      expect(look.textFont).toContain('Nunito');
      expect(look.textSize).toBeGreaterThanOrEqual(14);
      expect(look.smallest).toBeGreaterThanOrEqual(12);
      expect(look.fits).toBe(true);
      expect(look.headings).toBeGreaterThanOrEqual(5);
    });

    test('links to the other page and back to the app, with big targets', async ({ page }) => {
      await page.goto('./' + p.file);
      const foot = page.locator('nav.cz-foot');
      for (const name of [p.other, 'Open the app']) {
        const link = foot.getByRole('link', { name, exact: true });
        await expect(link).toBeVisible();
        expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
      await foot.getByRole('link', { name: p.other, exact: true }).click();
      await expect(page.locator('h1')).toHaveText(p.other);
      await page.locator('nav.cz-foot').getByRole('link', { name: 'Open the app', exact: true }).click();
      await expect(page.locator('#sync')).toHaveText('All saved');
    });
  });
}
