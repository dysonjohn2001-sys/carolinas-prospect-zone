import fs from 'node:fs';
import { sheet, tab } from './fixtures.js';
import { API, CONTROL, OWNER, expect, freshBackend, gate, setUpTeam, signIn, test } from './team.js';

/*
 * Sprint 2 at phone size, signed in, against the real Worker code: the backup
 * import, the diamond on Today, the offline shell, and the Diamond design on
 * every converted screen.
 */
freshBackend();

/* Today's date as the app sees it (Eastern Time). */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());

/* A backup in the old app's shape: 49 videos, a clip with no notes, a clip with a review under the old key, and a workout for today. */
function backupFile(testInfo, { withToday = true } = {}) {
  const t = today();
  const backup = {
    exportedAt: new Date().toISOString(),
    timeZone: 'America/New_York',
    workouts: [
      { id: 'w-old', date: '2026-01-05', status: 'completed', cats: ['hitting'], duration: 30, items: [], title: 'An older session' },
      ...(withToday
        ? [{ id: 'w-today', date: t, status: 'planned', cats: ['hitting'], title: 'Cage work', items: ['Tee work', 'Front toss', 'Soft toss', 'Live swings'].map((name, i) => ({ id: 'i' + i, name, sets: 3, reps: 8, done: false })) }]
        : []),
    ],
    drills: [{ id: 'd1', name: 'Tee work', category: 'hitting' }],
    videos: Array.from({ length: 49 }, (_, i) => ({ id: 'v' + i, title: 'Training video ' + (i + 1), url: 'https://example.test/watch/' + i, status: 'towatch', createdAt: '2026-01-01T00:00:00.000Z' })),
    goals: [{ id: 'g1', title: 'Three sessions a week', type: 'sessions', perWeek: 3 }],
    journal: [
      { id: 'j-empty', assetId: 'a'.repeat(32), contentType: 'video/mp4', size: 1000, date: t, category: 'hitting', title: '', wentWell: '', workOn: '', feedback: '' },
      { id: 'j-notes', assetId: 'b'.repeat(32), contentType: 'video/mp4', size: 1000, date: t, category: 'hitting', title: 'Cage swing', wentWell: 'Stayed back', analyses: [{ id: 'r1', result: { mainFix: 'Quiet head', ['tell' + 'Someone']: 'Nice work' } }] },
    ],
    meta: [{ id: 'settings', weeklyTarget: 3 }],
  };
  const file = testInfo.outputPath('backup.json');
  fs.writeFileSync(file, JSON.stringify(backup));
  return file;
}
const EXPECTED = { workouts: 2, drills: 1, videos: 49, goals: 1, journal: 1, meta: 1 };
const TOTAL = 55;

async function bringIn(page, file) {
  await page.locator('#gearBtn').click();
  await sheet(page).locator('[data-x=import]').click();
  const s = sheet(page);
  await expect(s.locator('.shead h2')).toHaveText('Bring in a backup');
  await s.locator('[name=backup]').setInputFiles(file);
  await expect(s.locator('[data-count=videos]')).toHaveText('49');
  await expect(s.locator('[data-left]')).toContainText('1 clip has no notes or review');
  await s.locator('[data-imp=go]').click();
  await expect(s).toContainText(`All ${TOTAL} records are in`);
  await expect(s.locator('[data-count=videos]')).toHaveText('49 of 49');
  await expect(s.locator('[data-imp=done]')).toHaveText('Brought in');
  await s.locator('[data-act=close]').first().click();
}
const counts = async (request) => (await request.post(CONTROL + '/counts')).json();

test('a coach brings in the old backup; the counts match, and a second run changes nothing', async ({ page, google, request }, testInfo) => {
  await signIn(page, google, OWNER);
  await setUpTeam(page);
  const file = backupFile(testInfo);

  await bringIn(page, file);
  expect(await counts(request)).toEqual(EXPECTED);

  await tab(page, 'videos').click();
  await expect(page.locator('#vb [data-act=vopen]')).toHaveCount(49);
  await tab(page, 'progress').click();
  await page.locator('[data-act=pseg][data-v=clips]').click();
  await expect(page.locator('#vb')).toContainText('Cage swing');

  await bringIn(page, file);
  expect(await counts(request)).toEqual(EXPECTED);

  /* The data is the server's, not just this page's. */
  await page.reload();
  await expect(page.locator('#sync')).toHaveText('All saved');
  await tab(page, 'videos').click();
  await expect(page.locator('#vb [data-act=vopen]')).toHaveCount(49);
});

test('a file that is not a backup is refused in words and nothing is sent', async ({ page, google, request }, testInfo) => {
  await signIn(page, google, OWNER);
  await setUpTeam(page);
  const file = testInfo.outputPath('notes.json');
  fs.writeFileSync(file, '{"hello":"world"}');
  await page.locator('#gearBtn').click();
  await sheet(page).locator('[data-x=import]').click();
  const s = sheet(page);
  await s.locator('[name=backup]').setInputFiles(file);
  await expect(s.locator('.cz-notice')).toContainText("doesn't look like a full backup");
  await expect(s.locator('[data-imp=go]')).toHaveCount(0);
  expect(await counts(request)).toEqual({});
});

test('ticking drills on Today moves the runner around the bases and scores the run', async ({ page, google }, testInfo) => {
  await signIn(page, google, OWNER);
  await setUpTeam(page);
  await bringIn(page, backupFile(testInfo));

  const picture = page.locator('#vb .cz-diamond');
  const status = page.locator('#vb .cz-hero__status');
  const rows = page.locator('#vb .cz-row');
  await expect(picture).toHaveCount(1);
  await expect(status).toHaveText('At bat');
  await expect(page.locator('#vb .cz-hero')).toContainText('0 of 4 drills done');
  await expect(picture).toHaveAttribute('aria-label', 'Baseball diamond. Runner: at bat.');
  await expect(rows).toHaveCount(4);

  await rows.nth(0).click();
  await expect(status).toHaveText('On first');
  await expect(rows.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sync')).toHaveText('All saved');

  /* The tick is on the server: it is still there after a reload. */
  await page.reload();
  await expect(page.locator('#sync')).toHaveText('All saved');
  await expect(status).toHaveText('On first');

  await rows.nth(1).click();
  await expect(status).toHaveText('On second');
  await rows.nth(2).click();
  await expect(status).toHaveText('On third');
  await expect(page.locator('#vb .cz-tile').first()).toContainText('0/3');
  await rows.nth(3).click();
  await expect(status).toHaveText('Run scored!');
  await expect(picture).toHaveAttribute('aria-label', 'Baseball diamond. Run scored!');
  await expect(page.locator('#vb .cz-tile').first()).toContainText('1/3');

  /* Unticking moves the runner back, with no message. */
  await rows.nth(3).click();
  await expect(status).toHaveText('On third');
  await expect(page.locator('#vb .cz-tile').first()).toContainText('0/3');
  await expect(page.locator('#toast')).toBeHidden();

  /* Player mode shows the same diamond in a player's words, and greets the player by first name. */
  await page.locator('.mode [data-v=player]').click();
  await expect(page.locator('#title')).toHaveText('Hi, Avery!');
  await expect(page.locator('#vb .cz-diamond')).toHaveCount(1);
  await expect(status).toHaveText('On third');
});

test('a rest day shows the diamond with no runner', async ({ page, google }) => {
  await signIn(page, google, OWNER);
  await setUpTeam(page);
  await expect(page.locator('#vb .cz-hero__status')).toHaveText('Nothing assigned today');
  await expect(page.locator('#vb .cz-runner')).toHaveCount(0);
  await page.locator('.mode [data-v=player]').click();
  await expect(page.locator('#vb .cz-hero__status')).toHaveText('Rest day');
  await expect(page.locator('#vb .cz-diamond')).toHaveAttribute('aria-label', 'Baseball diamond. Rest day.');
});

test('the app can be installed, and its own files are kept for opening offline', async ({ page, google, request, baseURL }, testInfo) => {
  const manifest = await (await request.get(baseURL + 'manifest.webmanifest')).json();
  expect(manifest.name).toBe('Carolinas Prospect Zone');
  expect(manifest.display).toBe('standalone');
  for (const icon of manifest.icons) expect((await request.get(new URL(icon.src, baseURL + 'manifest.webmanifest').href)).ok()).toBe(true);
  expect(await (await request.get(baseURL + 'sw.js')).text()).toContain('cpz-shell-');

  await signIn(page, google, OWNER);
  await setUpTeam(page);
  await bringIn(page, backupFile(testInfo));
  await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href', /manifest\.webmanifest$/);

  /* The service worker has saved the page and its files. */
  const kept = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    for (let i = 0; i < 50; i++) {
      const names = (await caches.keys()).filter((k) => k.startsWith('cpz-shell-'));
      if (names.length) {
        const keys = await (await caches.open(names[0])).keys();
        if (keys.length > 5) return keys.map((r) => new URL(r.url).pathname);
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    return [];
  });
  expect(kept).toContain('/');
  expect(kept.some((p) => /\/assets\/main-.*\.js$/.test(p))).toBe(true);
  expect(kept.some((p) => p.endsWith('.map'))).toBe(false);

  /* With the phone offline the app still opens, shows what it last saw, and takes a tick that is sent later. */
  /* The browser's offline switch does not always reach requests that pass a service worker, so the backend is cut off as well. */
  await page.route(API + '/**', (route) => route.abort());
  await page.context().setOffline(true);
  await page.reload();
  await expect(gate(page)).toBeHidden();
  /* It really is offline, and the page's own scripts and styles came from the saved copy. */
  expect(await page.evaluate(() => [navigator.onLine, !!navigator.serviceWorker.controller])).toEqual([false, true]);
  await expect(page.locator('#offline')).toBeVisible();
  await expect(page.locator('#vb .cz-hero')).toContainText('0 of 4 drills done');
  await page.locator('#vb .cz-row').first().click();
  await expect(page.locator('#vb .cz-hero__status')).toHaveText('On first');
  await expect(page.locator('#sync')).not.toHaveText('All saved');

  await page.unroute(API + '/**');
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('#offline')).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#sync')).toHaveText('All saved', { timeout: 20_000 });
  await page.reload();
  await expect(page.locator('#sync')).toHaveText('All saved');
  await expect(page.locator('#vb .cz-hero__status')).toHaveText('On first');
});

test('every converted screen follows the Diamond design on a phone', async ({ page, google }, testInfo) => {
  await signIn(page, google, OWNER);
  await setUpTeam(page);
  await bringIn(page, backupFile(testInfo));

  const audit = () =>
    page.evaluate(() => {
      const out = { small: [], tiny: [], fonts: [], red: [], wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      const seen = (el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
      };
      const where = (el) => `${el.tagName.toLowerCase()}.${el.className && el.className.baseVal === undefined ? el.className : ''} "${(el.textContent || '').trim().slice(0, 24)}"`;
      const roots = [document.querySelector('#top'), document.querySelector('.mode'), document.querySelector('#view'), document.querySelector('#nav'), ...document.querySelectorAll('.sheet')].filter(Boolean);
      for (const root of roots) {
        for (const el of root.querySelectorAll('button, a, input, select, textarea')) {
          if (!seen(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.height < 43.5 || r.width < 43.5) out.small.push(where(el) + ` ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
        for (const el of root.querySelectorAll('*')) {
          if (!seen(el) || el.closest('svg')) continue;
          const s = getComputedStyle(el);
          const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
          if (!own) continue;
          if (parseFloat(s.fontSize) < 12) out.tiny.push(where(el) + ' ' + s.fontSize);
          if (!/Fredoka|Nunito/.test(s.fontFamily)) out.fonts.push(where(el) + ' ' + s.fontFamily);
          const m = s.color.match(/\d+/g).map(Number);
          if (m[0] > 150 && m[1] < 90 && m[2] < 90) out.red.push(where(el) + ' ' + s.color);
        }
      }
      return out;
    });
  /* CPZ_SHOTS=<folder> also saves a picture of each screen, for the look-before-review step. */
  const shots = process.env.CPZ_SHOTS;
  const clean = async (name) => {
    if (shots) await page.screenshot({ path: `${shots}/${testInfo.project.name}-${name.replace(/\W+/g, '-')}.png`, fullPage: !/sheet|editor|detail|settings/.test(name) });
    const a = await audit();
    expect.soft(a.small, `${name}: tap targets under 44px`).toEqual([]);
    expect.soft(a.tiny, `${name}: text under 12px`).toEqual([]);
    expect.soft(a.fonts, `${name}: text not in the design fonts`).toEqual([]);
    expect.soft(a.red, `${name}: red text`).toEqual([]);
    expect.soft(a.wide, `${name}: sideways scroll`).toBeLessThanOrEqual(0);
  };

  /* The page is sky, the header is the shared part, and the bar has five places with ink text on blue for the current one. */
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(232, 242, 250)');
  await expect(page.locator('#nav button')).toHaveCount(5);
  const current = page.locator('#nav [aria-current=page]');
  expect(await current.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color])).toEqual(['rgb(123, 175, 212)', 'rgb(19, 41, 75)']);

  for (const name of ['home', 'workouts', 'drills', 'videos', 'progress']) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute('aria-current', 'page');
    await clean(name);
  }
  await tab(page, 'progress').click();
  for (const seg of ['goals', 'clips']) {
    await page.locator(`[data-act=pseg][data-v=${seg}]`).click();
    await clean('progress ' + seg);
  }

  /* Sheets: a detail, an editor, settings. */
  await tab(page, 'workouts').click();
  await page.locator('#vb [data-act=wopen]').first().click();
  await clean('workout detail');
  await sheet(page).locator('[data-act=wedit]').click();
  await clean('workout editor');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('#gearBtn').click();
  await clean('settings');
  await page.keyboard.press('Escape');

  await page.locator('.mode [data-v=player]').click();
  await clean('player');

  /* A desktop window: one centered column, no sideways scroll. */
  await page.locator('.mode [data-v=parent]').click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await clean('desktop today');
  const column = await page.locator('#view').boundingBox();
  expect(column.width).toBeLessThanOrEqual(720);
  expect(Math.abs(column.x + column.width / 2 - 640)).toBeLessThan(8);
});
