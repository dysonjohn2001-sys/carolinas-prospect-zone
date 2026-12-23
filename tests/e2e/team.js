import { test as base, expect } from '@playwright/test';

/*
 * Shared by the signed-in phone tests. They run against the real Worker code
 * on this machine. Google is a stand-in: the test decides who "signs in". The
 * backend is shared, so these tests run one at a time and each starts from
 * empty tables.
 */
export const API = 'http://127.0.0.1:8788';
export const CONTROL = 'http://127.0.0.1:8789';
export const OWNER = { sub: 'g-owner', email: 'head.coach@example.test', name: 'Head Coach' };
const code = (profile) => Buffer.from(JSON.stringify(profile)).toString('base64url');

export const test = base.extend({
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
export { expect };

export const gate = (page) => page.locator('#gate');
export const title = (page) => page.locator('#gate h1');
export const signInButton = (page) => page.locator('[data-gate=signin]');

export async function signIn(page, google, profile) {
  google.profile = profile;
  await page.goto('./');
  await signInButton(page).click();
}

export async function setUpTeam(page) {
  await expect(title(page)).toHaveText('Set up your team');
  await page.locator('[name=teamName]').fill('Test Team');
  await page.locator('[name=playerFirstName]').fill('Avery');
  await page.locator('[name=playerLastInitial]').fill('a');
  await page.locator('[data-gate=setup]').click();
  await expect(gate(page)).toBeHidden();
  await expect(page.locator('#sync')).toHaveText('All saved');
}

/* Empty the local backend before each test in a file. */
export function freshBackend() {
  test.describe.configure({ mode: 'serial' });
  test.beforeEach(async ({ request }) => {
    expect((await request.post(CONTROL + '/reset')).ok()).toBe(true);
  });
}
