import { test, expect, openApp, tab, LEGACY } from './fixtures.js';

/* Guarantees that are new in the repository version: demo mode, neutral labels, no outside requests. */
test.describe('demo mode', () => {
  test.skip(LEGACY, 'new in the repository version');

  test('says it is a demo and uses neutral labels', async ({ page }) => {
    await openApp(page);
    await expect(page).toHaveTitle('Carolinas Prospect Zone');
    await expect(page.locator('#title')).toHaveText('Today');
    await expect(page.locator('.mode [data-v=player]')).toHaveText('Player');
    await expect(page.locator('#demo')).toContainText('Demo');
    await expect(page.locator('#demo')).toContainText('this browser');

    /* The banner is new, so it uses the chosen design's tokens: gold tag, ink text, body font. */
    const style = await page.locator('#demo').evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, fg: s.color, font: s.fontFamily, size: parseFloat(s.fontSize) };
    });
    expect(style.bg).toBe('rgb(245, 185, 66)');
    expect(style.fg).toBe('rgb(19, 41, 75)');
    expect(style.font).toContain('Nunito');
    expect(style.size).toBeGreaterThanOrEqual(12);
  });

  test('makes no request outside its own origin and loads without errors', async ({ page, baseURL }) => {
    const origin = new URL(baseURL).origin;
    const outside = [];
    const failed = [];
    const errors = [];
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u);
    });
    page.on('response', (r) => {
      if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
    });
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await openApp(page);
    for (const t of ['workouts', 'drills', 'videos', 'progress', 'home']) await tab(page, t).click();
    await page.waitForLoadState('networkidle');
    expect(outside).toEqual([]);
    expect(failed).toEqual([]);
    expect(errors).toEqual([]);
  });

  test.describe('first visit', () => {
    test.use({ seeded: true });

    test('loads example data once and keeps edits after a reload', async ({ page }) => {
      await openApp(page);
      await tab(page, 'drills').click();
      const cards = page.locator('#vb [data-act=dopen]');
      await expect(cards.first()).toBeVisible();
      const n = await cards.count();
      expect(n).toBeGreaterThanOrEqual(3);
      await expect(page.locator('#vb .pill.ex').first()).toHaveText('Example');

      await cards.first().click();
      await page.locator('.sheet [data-act=ddel]').click();
      await page.locator('#okb').click();
      await expect(cards).toHaveCount(n - 1);

      await page.reload();
      await expect(page.locator('#sync')).toHaveText('All saved');
      await tab(page, 'drills').click();
      await expect(cards).toHaveCount(n - 1);
    });
  });
});
