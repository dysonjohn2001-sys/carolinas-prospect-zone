import { test as base, expect } from '@playwright/test';
import { quickLog, sheet, tab, toast } from './fixtures.js';

/*
 * The signed-in app at phone size, against the real Worker code running
 * locally. Google is a stand-in: the test decides who "signs in". The backend
 * is shared, so these tests run one at a time and each starts from empty tables.
 */
const API = 'http://127.0.0.1:8788';
const CONTROL = 'http://127.0.0.1:8789';
const OWNER = { sub: 'g-owner', email: 'head.coach@example.test', name: 'Head Coach' };
const code = (profile) => Buffer.from(JSON.stringify(profile)).toString('base64url');

const test = base.extend({
  /* Who Google says is signing in. Set it before tapping the button. */
  google: async ({ page }, use) => {
    const who = { profile: OWNER, deny: false };
    /*
     * The trip to Google never leaves this machine. The Worker's own redirect
     * is read here, and the browser is sent straight back to the Worker's
     * callback as Google would send it. Nothing is ever asked of Google itself.
     */
    await page.route(API + '/auth/google/start**', async (route) => {
      const res = await route.fetch({ maxRedirects: 0 });
      const go = new URL(res.headers()['location']);
      expect(go.origin).toBe('https://accounts.google.com');
      const back = new URL(go.searchParams.get('redirect_uri'));
      back.searchParams.set('state', go.searchParams.get('state'));
      if (who.deny) back.searchParams.set('error', 'access_denied');
      else back.searchParams.set('code', code(who.profile));
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `<!doctype html><meta http-equiv="refresh" content="0;url=${back.href.replace(/&/g, '&amp;')}"><title>Stand-in for Google</title>`,
      });
    });
    await page.route('https://accounts.google.com/**', (route) => route.abort());
    await use(who);
  },
});

test.describe.configure({ mode: 'serial' });
test.beforeEach(async ({ request }) => {
  expect((await request.post(CONTROL + '/reset')).ok()).toBe(true);
});

const gate = (page) => page.locator('#gate');
const title = (page) => page.locator('#gate h1');
const signInButton = (page) => page.locator('[data-gate=signin]');

async function signIn(page, google, profile) {
  google.profile = profile;
  await page.goto('./');
  await signInButton(page).click();
}

async function setUpTeam(page) {
  await expect(title(page)).toHaveText('Set up your team');
  await page.locator('[name=teamName]').fill('Test Team');
  await page.locator('[name=playerFirstName]').fill('Avery');
  await page.locator('[name=playerLastInitial]').fill('a');
  await page.locator('[data-gate=setup]').click();
  await expect(gate(page)).toBeHidden();
  await expect(page.locator('#sync')).toHaveText('All saved');
}

test('a visitor sees the sign-in screen and nothing else', async ({ page }) => {
  const backend = [];
  page.on('request', (r) => r.url().startsWith(API) && backend.push(r.url()));
  await page.goto('./');
  await expect(title(page)).toHaveText('Sign in');
  await expect(signInButton(page)).toHaveText('Sign in with Google');
  for (const sel of ['body > header', '#view', '#nav', '#demo']) await expect(page.locator(sel)).toBeHidden();
  expect(backend).toEqual([]);

  /* The Diamond design: ink button with white display type, big targets, nothing wider than the phone. */
  const look = await signInButton(page).evaluate((el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return { bg: s.backgroundColor, fg: s.color, font: s.fontFamily, height: r.height };
  });
  expect(look.bg).toBe('rgb(19, 41, 75)');
  expect(look.fg).toBe('rgb(255, 255, 255)');
  expect(look.font).toContain('Fredoka');
  expect(look.height).toBeGreaterThanOrEqual(50);
  const demo = page.getByRole('link', { name: 'See the demo' });
  expect((await demo.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('#gate')).backgroundColor)).toBe('rgb(232, 242, 250)');
  /* The header is ink on sky, not the old screens' navy bar. */
  const head = await page.locator('#gate .cz-header').evaluate((el) => {
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, fg: getComputedStyle(el.querySelector('h1')).color, position: s.position };
  });
  expect(head).toEqual({ bg: 'rgba(0, 0, 0, 0)', fg: 'rgb(19, 41, 75)', position: 'static' });

  /* The footer links sit in the page under the card, not in the old screens' fixed bottom bar, and the title shows no focus box. */
  const foot = await page.locator('#gate nav.cz-foot').evaluate((el) => {
    const s = getComputedStyle(el);
    return { position: s.position, bg: s.backgroundColor, top: el.getBoundingClientRect().top };
  });
  expect(foot.position).toBe('static');
  expect(foot.bg).toBe('rgba(0, 0, 0, 0)');
  expect(foot.top).toBeLessThan(600);
  expect(await title(page).evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');

  /* The first screen names the app and links to the privacy page and the terms. */
  await expect(page).toHaveTitle('Carolinas Prospect Zone');
  await expect(gate(page)).toContainText('Carolinas Prospect Zone is a private team app');
  for (const [name, file] of [['Privacy', 'privacy'], ['Terms of service', 'service']]) {
    const link = gate(page).getByRole('link', { name, exact: true });
    expect(await link.getAttribute('href')).toBe('./' + file);
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await gate(page).getByRole('link', { name: 'Privacy', exact: true }).click();
  await expect(page.locator('h1')).toHaveText('Privacy');
  await page.locator('nav.cz-foot').getByRole('link', { name: 'Open the app', exact: true }).click();
  await expect(title(page)).toHaveText('Sign in');

  await demo.click();
  await expect(page.locator('#demo')).toBeVisible();
  await expect(page.locator('#sync')).toHaveText('All saved');
  await expect(gate(page)).toBeHidden();
});

test('a signed-in account that is not on a team sees no data', async ({ page, google }) => {
  const docs = [];
  page.on('request', (r) => r.url().includes('/docs/') && docs.push(r.url()));
  await signIn(page, google, { sub: 'g-stranger', email: 'a.very.long.address.that.has.to.wrap.stranger@example.test', name: 'Stranger' });
  await expect(title(page)).toHaveText('Not on a team yet');
  await expect(title(page)).toBeFocused();
  await expect(gate(page)).toContainText('stranger@example.test');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const sel of ['body > header', '#view', '#nav']) await expect(page.locator(sel)).toBeHidden();
  expect(new URL(page.url()).search).toBe('');
  expect(docs).toEqual([]);

  await page.locator('[data-gate=retry]').click();
  await expect(title(page)).toHaveText('Not on a team yet');
  await page.locator('[data-gate=signout]').click();
  await expect(title(page)).toHaveText('Sign in');
  await page.reload();
  await expect(title(page)).toHaveText('Sign in');
});

test('the head coach sets up the team, then adds, edits and deletes, and the data is still there after a reload', async ({ page, google }) => {
  await signIn(page, google, OWNER);
  await expect(title(page)).toHaveText('Set up your team');

  /* An empty form is refused in words, in gold, and keeps what was typed. */
  await page.locator('[name=teamName]').fill('Test Team');
  await page.locator('[data-gate=setup]').click();
  const notice = page.locator('.cz-notice');
  await expect(notice).toContainText('Not saved yet');
  expect(await notice.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(253, 241, 214)');
  await expect(page.locator('[name=teamName]')).toHaveValue('Test Team');
  await setUpTeam(page);

  /* Add. */
  await quickLog(page, { note: 'Saved to the team' });
  await expect(toast(page)).toContainText('Workout logged');
  await expect(page.locator('.hero h2')).toHaveText('Nice work today');

  /* Edit: the weekly target lives in the meta collection. */
  await page.locator('#gearBtn').click();
  await sheet(page).locator('[data-chips=tgt]').getByRole('button', { name: '5', exact: true }).click();
  await expect(toast(page)).toContainText('Target set to 5');
  await expect(sheet(page)).toContainText('Signed in as head.coach@example.test');
  await page.locator('.sheet [data-act=close]').first().click();

  /* Still there after a reload: it came back from the server, not from this page. */
  await page.reload();
  await expect(page.locator('#sync')).toHaveText('All saved');
  await expect(page.locator('.hero h2')).toHaveText('Nice work today');
  await expect(page.locator('#vb .stats').first().locator('.stat').first()).toContainText('1/5');
  await expect(page.locator('#demo')).toBeHidden();

  /* Delete. */
  await tab(page, 'workouts').click();
  await page.locator('[data-act=wseg][data-v=history]').click();
  await page.locator('#vb [data-act=wopen]').first().click();
  await sheet(page).locator('[data-act=wdel]').click();
  await page.locator('#okb').click();
  await expect(toast(page)).toContainText('Workout deleted');
  await page.reload();
  await expect(page.locator('#sync')).toHaveText('All saved');
  await tab(page, 'workouts').click();
  await page.locator('[data-act=wseg][data-v=history]').click();
  await expect(page.locator('#vb [data-act=wopen]')).toHaveCount(0);

  /* Sign out ends the session here and on the server. */
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem('cpz-session')).token);
  await page.locator('#gearBtn').click();
  await sheet(page).locator('[data-x=signout]').click();
  await expect(title(page)).toHaveText('Sign in');
  expect(await page.evaluate(() => localStorage.getItem('cpz-session'))).toBeNull();
  const after = await page.request.get(API + '/v1/me', { headers: { authorization: 'Bearer ' + token } });
  expect(after.status()).toBe(401);
});

test('an invited coach joins the team and sees its player', async ({ page, google, request }) => {
  const world = await (await request.post(CONTROL + '/world')).json();
  google.profile = { sub: 'g-new-coach', email: 'new.coach@example.test', name: 'New Coach' };
  await page.goto('./?invite=' + world.invite);
  await expect(title(page)).toHaveText("You're invited");
  expect(new URL(page.url()).search).toBe('');
  await signInButton(page).click();
  await expect(gate(page)).toBeHidden();
  await expect(page.locator('#sync')).toHaveText('All saved');
  await tab(page, 'workouts').click();
  await page.locator('[data-act=wseg][data-v=history]').click();
  await expect(page.locator('#vb')).toContainText('Seeded by the head coach');
});

test('a cancelled or copied sign-in signs nobody in', async ({ page, google }) => {
  google.deny = true;
  await page.goto('./');
  await signInButton(page).click();
  await expect(title(page)).toHaveText('Sign in');
  await expect(page.locator('.cz-notice')).toContainText('cancelled');
  expect(new URL(page.url()).search).toBe('');

  /* A login code in the address, without the verifier this tab would hold, is worthless. */
  await page.goto('./?login=copied-from-somewhere-else-0123456789');
  await expect(title(page)).toHaveText('Sign in');
  await expect(page.locator('.cz-notice')).toContainText("didn't finish");
  expect(new URL(page.url()).search).toBe('');
  expect(await page.evaluate(() => localStorage.getItem('cpz-session'))).toBeNull();
});

test('with no connection it says so, and carries on when the connection is back', async ({ page, google }) => {
  await signIn(page, google, OWNER);
  await setUpTeam(page);

  await page.route(API + '/v1/me', (route) => route.abort());
  await page.reload();
  await expect(title(page)).toHaveText("Can't connect");
  await expect(page.locator('.cz-strip')).toContainText('Offline');
  await expect(page.locator('.cz-notice')).toBeVisible();

  await page.unroute(API + '/v1/me');
  await page.locator('[data-gate=retry]').click();
  await expect(gate(page)).toBeHidden();
  await expect(page.locator('#sync')).toHaveText('All saved');
});

test('an ended session returns to the sign-in screen', async ({ page, google, request }) => {
  await signIn(page, google, OWNER);
  await setUpTeam(page);
  await request.post(CONTROL + '/reset');
  await page.reload();
  await expect(title(page)).toHaveText('Sign in');
  await expect(page.locator('.cz-notice')).toContainText('sign in again');
});
