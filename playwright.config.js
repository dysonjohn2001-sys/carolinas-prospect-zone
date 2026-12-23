import { defineConfig, devices } from '@playwright/test';

/*
 * Phone-size browser tests. By default they run against two test builds served
 * by `vite preview` (`npm run build:demo` and `npm run build:team`). Set
 * CPZ_BASE_URL to point the demo tests at another host.
 *
 *   phone       the demo build: everything in the browser, no backend
 *   phone-team  the same app built with a backend address, signed in against
 *               the real Worker code running locally (tests/e2e/api-server.js).
 *               These files share one backend, so they run one at a time.
 *               Sound may play without a tap, so a test can check that a clip has sound.
 */
const external = !!process.env.CPZ_BASE_URL;
const baseURL = process.env.CPZ_BASE_URL || 'http://localhost:4173/';
const teamURL = 'http://localhost:4174/';
const TEAM_TESTS = /(signin|cutover|upload)\.spec\.js$/;

const phone = {
  ...devices['Pixel 7'],
  ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
};
const server = (command, url) => ({ command, url, reuseExistingServer: !process.env.CI, timeout: 60_000 });

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    timezoneId: 'America/New_York',
    locale: 'en-US',
  },
  projects: [
    { name: 'phone', testIgnore: TEAM_TESTS, use: phone },
    ...(external ? [] : [{ name: 'phone-team', testMatch: TEAM_TESTS, fullyParallel: false, workers: 1, use: { ...phone, baseURL: teamURL, launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } } }]),
  ],
  webServer: external
    ? undefined
    : [
        server('npm run preview', baseURL),
        server('npm run preview:team', teamURL),
        server('node tests/e2e/api-server.js', 'http://127.0.0.1:8788/health'),
      ],
});
