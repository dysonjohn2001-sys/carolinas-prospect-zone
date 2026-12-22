import { test, expect, LEGACY } from './fixtures.js';

/*
 * The shared parts of the "Diamond" design, checked against the design rules:
 * tokens, target sizes, states, focus rings, fonts, contrast traps, reduced motion.
 */
const INK = 'rgb(19, 41, 75)';
const WHITE = 'rgb(255, 255, 255)';
const BLUE = 'rgb(123, 175, 212)';
const BLUE_DONE = 'rgb(213, 230, 243)';
const GOLD = 'rgb(245, 185, 66)';
const SKY = 'rgb(232, 242, 250)';

const css = (locator, prop) => locator.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

test.describe('shared parts', () => {
  test.skip(LEGACY, 'new in the repository version');

  test.beforeEach(async ({ page }) => {
    await page.goto('./parts.html');
    await expect(page.locator('.cz-header h1')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
  });

  test('tokens match the design file', async ({ page }) => {
    /* Resolve each token through a probe element, so the check does not depend on how the build writes a color. */
    const tokens = await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'));
      const out = Object.fromEntries(
        ['--ink', '--sky', '--blue', '--blue-done', '--gold', '--paper', '--link', '--line-open'].map((k) => {
          probe.style.color = `var(${k})`;
          return [k, getComputedStyle(probe).color];
        }),
      );
      probe.remove();
      return out;
    });
    expect(tokens).toEqual({
      '--ink': 'rgb(19, 41, 75)',
      '--sky': 'rgb(232, 242, 250)',
      '--blue': 'rgb(123, 175, 212)',
      '--blue-done': 'rgb(213, 230, 243)',
      '--gold': 'rgb(245, 185, 66)',
      '--paper': 'rgb(255, 255, 255)',
      '--link': 'rgb(29, 92, 140)',
      '--line-open': 'rgb(107, 124, 144)',
    });
    expect(await css(page.locator('.cz').first(), 'background-color')).toBe(SKY);
    expect(await css(page.locator('.cz').first(), 'color')).toBe(INK);
  });

  test('all six parts render, in the two design fonts served by the site', async ({ page, baseURL }) => {
    for (const sel of ['.cz-header', '.cz-chip', '.cz-card', '.cz-row', '.cz-btn', '.cz-nav']) {
      await expect(page.locator(sel).first()).toBeVisible();
    }
    expect(await css(page.locator('.cz-header h1'), 'font-family')).toContain('Fredoka');
    expect(await css(page.locator('.cz-row__name').first(), 'font-family')).toContain('Nunito');
    const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')));
    expect(loaded).toContain('Fredoka');
    expect(loaded).toContain('Nunito');

    const origin = new URL(baseURL).origin;
    const outside = [];
    page.on('request', (r) => {
      if (!r.url().startsWith(origin) && !/^(blob|data):/.test(r.url())) outside.push(r.url());
    });
    await page.reload();
    await page.evaluate(() => document.fonts.ready);
    expect(outside).toEqual([]);
  });

  test('every tap target is at least 44 by 44, and no text is under 12px', async ({ page }) => {
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button, a[href], input, select')]
        .map((el) => ({ el: el.className || el.textContent.trim(), r: el.getBoundingClientRect() }))
        .filter((x) => x.r.width < 44 || x.r.height < 44)
        .map((x) => `${x.el}: ${Math.round(x.r.width)}x${Math.round(x.r.height)}`),
    );
    expect(small).toEqual([]);

    const tiny = await page.evaluate(() => {
      const out = [];
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const node = walk.currentNode;
        if (!node.textContent.trim()) continue;
        const size = parseFloat(getComputedStyle(node.parentElement).fontSize);
        if (size < 12) out.push(`${size}px: ${node.textContent.trim().slice(0, 30)}`);
      }
      return out;
    });
    expect(tiny).toEqual([]);
  });

  test('a chip is filled when selected and outlined when not', async ({ page }) => {
    const [on, off] = [page.locator('.cz-chip[data-mode=player]'), page.locator('.cz-chip[data-mode=coach]')];
    await expect(on).toHaveAttribute('aria-pressed', 'true');
    await expect(off).toHaveAttribute('aria-pressed', 'false');
    expect(await css(on, 'background-color')).toBe(INK);
    expect(await css(on, 'color')).toBe(WHITE);
    expect(await css(off, 'background-color')).toBe(WHITE);
    expect(await css(off, 'color')).toBe(INK);
    expect(await css(off, 'border-top-width')).toBe('3px');
    expect(await css(off, 'border-top-color')).toBe(INK);

    await off.click();
    await expect(off).toHaveAttribute('aria-pressed', 'true');
    await expect(on).toHaveAttribute('aria-pressed', 'false');
  });

  test('a check row flips between open and done, and back, with a tick as well as color', async ({ page }) => {
    const row = page.locator('.cz-row[data-drill=toss]');
    await expect(row).toHaveAttribute('aria-pressed', 'false');
    const mark = row.locator('.cz-row__mark');
    expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(52);
    expect(await css(row, 'background-color')).toBe(WHITE);
    expect(await css(row, 'border-top-color')).toBe(INK);
    expect(await css(mark.locator('svg'), 'opacity')).toBe('0');

    await row.click();
    await expect(row).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => css(row, 'background-color')).toBe(BLUE_DONE);
    expect(await css(row, 'border-top-color')).toBe(BLUE_DONE);
    expect(await css(mark, 'background-color')).toBe(GOLD);
    expect(await css(mark.locator('svg'), 'opacity')).toBe('1');

    await row.click();
    await expect(row).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => css(row, 'background-color')).toBe(WHITE);
  });

  test('the primary button flips to a past-tense label after it succeeds', async ({ page }) => {
    const btn = page.locator('.cz-btn').first();
    expect((await btn.boundingBox()).height).toBeGreaterThanOrEqual(50);
    expect(await css(btn, 'background-color')).toBe(INK);
    expect(await css(btn, 'color')).toBe(WHITE);
    await expect(btn).toHaveText('Add drills to today');
    await btn.click();
    await expect(btn).toHaveText('Added to today');
    expect(await css(btn, 'background-color')).toBe(WHITE);
    expect(await css(btn, 'color')).toBe(INK);
  });

  test('the nav bar shows the current place in blue with ink text, never white on blue', async ({ page }) => {
    const nav = page.locator('.cz-nav');
    expect(await css(nav, 'background-color')).toBe(INK);
    const items = nav.locator('button');
    expect(await items.count()).toBeGreaterThanOrEqual(3);
    expect(await items.count()).toBeLessThanOrEqual(4);
    const current = nav.locator('[aria-current=page]');
    expect(await css(current, 'background-color')).toBe(BLUE);
    expect(await css(current, 'color')).toBe(INK);
    const other = nav.locator('[data-nav=watch]');
    await expect(other).not.toHaveAttribute('aria-current', 'page');
    expect(await css(other, 'color')).toBe(WHITE);
    expect((await other.boundingBox()).height).toBeGreaterThanOrEqual(52);

    await other.click();
    await expect(other).toHaveAttribute('aria-current', 'page');
    expect(await css(other, 'color')).toBe(INK);

    const whiteOnBlue = await page.evaluate(
      ([white, blue]) =>
        [...document.querySelectorAll('*')].filter((el) => {
          const s = getComputedStyle(el);
          return s.color === white && s.backgroundColor === blue && el.textContent.trim();
        }).length,
      [WHITE, BLUE],
    );
    expect(whiteOnBlue).toBe(0);
  });

  test('keyboard focus shows a 3px ring: ink on light surfaces, white on the nav bar', async ({ page }) => {
    await page.keyboard.press('Tab');
    const first = page.locator(':focus');
    await expect(first).toHaveClass(/cz-chip/);
    expect(await css(first, 'outline-style')).toBe('solid');
    expect(await css(first, 'outline-width')).toBe('3px');
    expect(await css(first, 'outline-color')).toBe(INK);
    expect(await css(first, 'outline-offset')).toBe('2px');

    await page.locator('.cz-nav button').first().focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const navItem = page.locator('.cz-nav button:focus');
    expect(await css(navItem, 'outline-width')).toBe('3px');
    expect(await css(navItem, 'outline-color')).toBe(WHITE);
  });

  test('fits a 390px phone with no sideways scroll, and long names wrap', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const long = page.locator('.cz-row', { hasText: 'A very long drill name' });
    const box = await long.boundingBox();
    expect(box.width).toBeLessThanOrEqual(390);
    expect(box.height).toBeGreaterThan(52);
  });

  test.describe('with reduce motion on', () => {
    test.use({ reducedMotion: 'reduce' });
    test('nothing slides or fades', async ({ page }) => {
      const moving = await page.evaluate(() =>
        [...document.querySelectorAll('.cz, .cz *')].filter((el) => {
          const s = getComputedStyle(el);
          return parseFloat(s.transitionDuration) > 0 || (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0);
        }).length,
      );
      expect(moving).toBe(0);
    });
  });
});
