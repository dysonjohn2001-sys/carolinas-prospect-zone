import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { CLIP, sheet, tab, toast } from './fixtures.js';
import { API, CONTROL, OWNER, expect, freshBackend, setUpTeam, signIn, test } from './team.js';

/*
 * Sprint 3 at phone size, signed in, against the real Worker code with a local
 * bucket: a clip goes to the team's storage whole, survives a pause, a dropped
 * connection and a reload, and plays back from a one-hour link.
 */
freshBackend();

const MIB = 1024 * 1024;
const stored = async (request) => (await request.post(CONTROL + '/files')).json();
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

/* A file of a given size without writing its bytes: the middle is a hole. The app only needs its size and name until it uploads. */
function fileOfSize(testInfo, name, bytes) {
  const p = testInfo.outputPath(name);
  const fd = fs.openSync(p, 'w');
  fs.writeSync(fd, Buffer.from('not a real video, only the right size'));
  fs.ftruncateSync(fd, bytes);
  fs.closeSync(fd);
  return p;
}

async function openClips(page) {
  await tab(page, 'progress').click();
  await page.locator('[data-act=pseg][data-v=clips]').click();
}
async function addClip(page, file, title) {
  await page.locator('#vb [data-act=jnew]:not([data-an])').first().click();
  const s = sheet(page);
  await s.locator('[name=file]').setInputFiles(file);
  if (title) await s.locator('[name=title]').fill(title);
  return s;
}
const save = (s) => s.getByRole('button', { name: 'Save clip', exact: true }).click();
/* The first clip for a player: the guardian is asked before anything is stored. */
async function saveAndAgree(page, s) {
  await save(s);
  await expect(sheet(page).locator('.shead h2')).toHaveText('Store video of Avery?');
  await expect(sheet(page)).toContainText("your team's private storage");
  await sheet(page).locator('#okb').click();
}
const shot = async (page, name) => {
  if (process.env.CPZ_SHOTS) await page.screenshot({ path: `${process.env.CPZ_SHOTS}/upload-${name}.png` });
};

test('a clip is stored with the team, plays from a private link, and can be deleted', async ({ page, google, request }) => {
  await signIn(page, google, OWNER);
  await setUpTeam(page);
  await openClips(page);
  const s = await addClip(page, CLIP, 'Cage swing');
  await expect(s.locator('#big')).toContainText('Uploads as it is, with sound.');

  /* Saying no stores nothing. */
  const sent = [];
  page.on('request', (r) => /\/files(\/|$)/.test(new URL(r.url()).pathname) && sent.push(r.method()));
  await save(s);
  await expect(sheet(page).locator('.shead h2')).toHaveText('Store video of Avery?');
  await sheet(page).locator('[data-act=close]').last().click();
  await expect(s.getByRole('button', { name: 'Save clip', exact: true })).toBeEnabled();
  expect(sent).toEqual([]);
  expect(await stored(request)).toEqual([]);

  await saveAndAgree(page, s);
  await expect(toast(page)).toContainText('Clip saved');

  const files = await stored(request);
  expect(files.map((f) => [f.kind, f.status])).toEqual([['playback', 'ready'], ['poster', 'ready']]);
  expect(files[0].bytes).toBe(fs.statSync(CLIP).size);

  await page.locator('#vb [data-act=jopen]').first().click();
  const video = sheet(page).locator('video');
  await expect(video).toHaveAttribute('src', new RegExp('^' + API + '/play/[A-Za-z0-9_-]{40,}$'));
  await expect.poll(() => video.evaluate((v) => v.readyState)).toBeGreaterThanOrEqual(1);
  expect(await video.evaluate((v) => v.videoWidth)).toBeGreaterThan(0);
  /* The link is not the file's address: without it there is nothing to fetch, and nothing is public. */
  expect((await request.get(API + '/play/' + 'a'.repeat(43))).status()).toBe(404);
  const src = await video.getAttribute('src');
  expect((await request.get(src, { headers: { range: 'bytes=0-9' } })).status()).toBe(206);

  /* Still there, from the server, after a reload. */
  await page.reload();
  await expect(page.locator('#sync')).toHaveText('All saved');
  await openClips(page);
  await expect(page.locator('#vb')).toContainText('Cage swing');

  await page.locator('#vb [data-act=jopen]').first().click();
  await sheet(page).locator('[data-act=jdel]').click();
  await page.locator('#okb').click();
  await expect(toast(page)).toContainText('Clip deleted');
  expect(await stored(request)).toEqual([]);
  expect((await request.get(src)).status()).toBe(404);
});

test('a 701 MB file is refused before anything is sent', async ({ page, google, request }, testInfo) => {
  await signIn(page, google, OWNER);
  await setUpTeam(page);
  await openClips(page);
  const sent = [];
  page.on('request', (r) => /\/files/.test(r.url()) && sent.push(r.method() + ' ' + r.url()));
  const s = await addClip(page, fileOfSize(testInfo, 'too-big.mp4', 701 * MIB));
  await expect(s.locator('#big')).toContainText('That file is 701 MB. The limit is 700 MB.');
  await save(s);
  await expect(toast(page)).toContainText('The limit is 700 MB');
  expect(sent).toEqual([]);
  expect(await stored(request)).toEqual([]);
});

test('a large upload can be paused, survives a dropped connection and a reload, and arrives whole', async ({ page, google, request }, testInfo) => {
  test.setTimeout(120_000);
  const SIZE = 128 * MIB + 12345;
  const file = fileOfSize(testInfo, 'practice.mp4', SIZE);
  await signIn(page, google, OWNER);
  await setUpTeam(page);
  await openClips(page);

  /* Slow each part a little so there is time to act mid-upload. */
  let cut = false;
  const parts = [];
  await page.route(API + '/v1/**/parts/*', async (route) => {
    if (cut) return route.abort();
    await new Promise((r) => setTimeout(r, 350));
    parts.push(route.request().url().split('/').pop());
    return route.continue();
  });

  let s = await addClip(page, file, 'Full practice');
  await expect(s.locator('#big')).toContainText('The whole video uploads');
  await saveAndAgree(page, s);
  const card = s.locator('#upst .cz-card');
  await expect(card.locator('.cz-card__title')).toHaveText('Uploading');
  await expect(card.locator('[data-up-line]')).toContainText('of 128 MB');
  await expect.poll(() => parts.length).toBeGreaterThan(0);

  /* Pause holds; Resume carries on. */
  await card.locator('[data-up-act=pause]').click();
  await expect(card.locator('.cz-card__title')).toHaveText('Upload paused');
  await shot(page, 'paused');
  await page.waitForTimeout(800);
  const heldAt = (await stored(request))[0];
  expect(heldAt).toMatchObject({ kind: 'original', bytes: SIZE, status: 'uploading' });
  const whilePaused = parts.length;
  await page.waitForTimeout(800);
  expect(parts.length).toBe(whilePaused);
  await card.locator('[data-up-act=resume]').click();

  /* The connection drops for a few seconds. The upload waits and then carries on by itself. */
  cut = true;
  await expect(card.locator('[data-up-sub]')).toHaveText('Waiting for the connection…');
  await page.waitForTimeout(1500);
  cut = false;
  await expect.poll(() => parts.length, { timeout: 20_000 }).toBeGreaterThan(whilePaused);

  /* The page is closed mid-upload. */
  await page.reload();
  await expect(page.locator('#sync')).toHaveText('All saved');
  expect((await stored(request))[0].status).toBe('uploading');
  await openClips(page);
  const unfinished = page.locator('[data-unfinished]');
  await expect(unfinished).toContainText("An upload didn't finish.");
  await expect(unfinished).toContainText('practice.mp4, 128 MB');

  const before = parts.length;
  await unfinished.locator('[data-act=jnew]').click();
  s = sheet(page);
  await s.locator('[name=file]').setInputFiles(file);
  await s.locator('[name=title]').fill('Full practice');
  await expect(s.locator('#big')).toContainText('picks up the upload you started earlier');
  await save(s);
  await expect(toast(page)).toContainText('Clip saved', { timeout: 60_000 });

  /* It arrived whole, as one file, and the parts that were already there were not sent again. */
  const files = await stored(request);
  expect(files.filter((f) => f.kind === 'original')).toEqual([{ kind: 'original', bytes: SIZE, status: 'ready', type: 'video/mp4', starred: 0 }]);
  expect(parts.length - before).toBeLessThan(13);
  expect(new Set(parts).size).toBe(13);
  await expect(page.locator('[data-unfinished]')).toHaveCount(0);

  /* The clip says how long the full-size file is kept, and a star keeps it. */
  await page.locator('#vb [data-act=jopen]').first().click();
  await expect(sheet(page)).toContainText('Full-size video kept until');
  await shot(page, 'clip-detail');
  await sheet(page).locator('[data-act=jstar]').click();
  await expect(toast(page)).toContainText('Starred');
  expect((await stored(request)).find((f) => f.kind === 'original').starred).toBe(1);
  await expect(sheet(page).locator('[data-act=jstar]')).toHaveAttribute('aria-pressed', 'true');

  /* The head coach sees the storage meter. */
  await page.keyboard.press('Escape');
  await page.locator('#gearBtn').click();
  await expect(sheet(page).locator('#meter')).toContainText('134 MB of 8.0 GB used');
  await expect(sheet(page).locator('#meter')).toContainText('The app stops at 8.0 GB so the free 10.0 GB is never reached.');
  await expect(sheet(page).locator('#meter')).toContainText(/Uploads this month: \d+ of 500,000 storage steps\./);
  await expect(sheet(page).locator('#meter')).toContainText('1 file');
  await sheet(page).locator('#meter').scrollIntoViewIfNeeded();
  await shot(page, 'settings-storage');
});

test('cancelling an upload leaves nothing behind', async ({ page, google, request }, testInfo) => {
  await signIn(page, google, OWNER);
  await setUpTeam(page);
  await openClips(page);
  await page.route(API + '/v1/**/parts/*', async (route) => {
    await new Promise((r) => setTimeout(r, 400));
    return route.continue();
  });
  const s = await addClip(page, fileOfSize(testInfo, 'cancel-me.mp4', 45 * MIB));
  await saveAndAgree(page, s);
  await expect(s.locator('#upst .cz-card__title')).toHaveText('Uploading');
  await s.locator('[data-up-act=cancel]').click();
  await expect(toast(page)).toContainText('Upload cancelled. Nothing was saved.');
  await expect.poll(() => stored(request)).toEqual([]);
  await expect(s.getByRole('button', { name: 'Save clip', exact: true })).toBeEnabled();
});

test('a guardian can take back the yes, which deletes the stored clips and keeps the notes', async ({ page, google, request }) => {
  await signIn(page, google, OWNER);
  await setUpTeam(page);
  await page.locator('#gearBtn').click();
  await expect(sheet(page).locator('#consent')).toContainText('No video of Avery is stored.');
  await page.keyboard.press('Escape');

  await openClips(page);
  const s = await addClip(page, CLIP, 'Keep my notes');
  await saveAndAgree(page, s);
  await expect(toast(page)).toContainText('Clip saved');
  expect(await stored(request)).toHaveLength(2);

  await page.locator('#gearBtn').click();
  await expect(sheet(page).locator('#consent')).toContainText('agreed on');
  await sheet(page).locator('[data-x=unconsent]').click();
  await expect(sheet(page)).toContainText('Every stored clip and photo of Avery is deleted');
  await page.locator('#okb').click();
  await expect(toast(page)).toContainText('Stored video deleted.');
  expect(await stored(request)).toEqual([]);
  await expect(page.locator('#consent')).toContainText('No video of Avery is stored.');
  await page.keyboard.press('Escape');
  await expect(page.locator('#vb')).toContainText('Keep my notes');
});

test('a large clip gets a small copy that plays with sound', async ({ page, google, request }, testInfo) => {
  test.skip(!hasFfmpeg, 'needs ffmpeg to make a real video with sound');
  test.setTimeout(240_000);
  /* 24 seconds of 1080p moving picture with a tone, over the 30 MB line, in codecs every Chromium can read. */
  const file = testInfo.outputPath('with-sound.webm');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '24', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '24M', '-minrate', '24M', '-maxrate', '24M', '-c:a', 'libopus', '-b:a', '96k', file]);
  const size = fs.statSync(file).size;
  expect(size).toBeGreaterThan(30 * MIB);

  await signIn(page, google, OWNER);
  await setUpTeam(page);
  await openClips(page);
  const s = await addClip(page, file, 'Game at-bat');
  await saveAndAgree(page, s);
  await expect(s.locator('#upst [data-up=copy] .cz-card__title')).toHaveText('Making the small copy', { timeout: 60_000 });
  await expect(toast(page)).toContainText('Clip saved', { timeout: 180_000 });

  const files = await stored(request);
  expect(files.map((f) => f.kind).sort()).toEqual(['original', 'playback', 'poster']);
  const copy = files.find((f) => f.kind === 'playback');
  expect(copy.status).toBe('ready');
  expect(copy.bytes).toBeLessThan(30 * MIB);
  expect(copy.bytes).toBeLessThan(size);

  /* The small copy plays by default, with sound; the switch plays the original. */
  await page.locator('#vb [data-act=jopen]').first().click();
  const video = sheet(page).locator('video');
  const small = await video.getAttribute('src');
  const played = await video.evaluate(async (v) => {
    v.muted = false;
    v.volume = 0.01;
    await v.play();
    await new Promise((r) => setTimeout(r, 2500));
    v.pause();
    return { time: v.currentTime, width: v.videoWidth, height: v.videoHeight, audioBytes: v.webkitAudioDecodedByteCount };
  });
  expect(played.time).toBeGreaterThan(1);
  expect(Math.max(played.width, played.height)).toBeLessThanOrEqual(1280);
  expect(played.audioBytes).toBeGreaterThan(0);
  await sheet(page).locator('[data-act=jq]').click();
  await expect(sheet(page).locator('[data-act=jq]')).toHaveText('Playing: original quality');
  await expect(sheet(page).locator('video')).not.toHaveAttribute('src', small);
});

test('a 699 MB file uploads whole', async ({ page, google, request }, testInfo) => {
  test.skip(!process.env.CPZ_BIG, 'set CPZ_BIG=1 to run the full-size upload (slow, and needs about 2 GB of memory)');
  test.setTimeout(900_000);
  const SIZE = 699 * MIB;
  await signIn(page, google, OWNER);
  await setUpTeam(page);
  await openClips(page);
  const s = await addClip(page, fileOfSize(testInfo, 'full-size.mp4', SIZE), 'Whole game');
  await saveAndAgree(page, s);
  await expect(s.locator('#upst [data-up-line]').first()).toContainText('of 699 MB');
  await expect(toast(page)).toContainText('Clip saved', { timeout: 840_000 });
  expect((await stored(request)).find((f) => f.kind === 'original')).toMatchObject({ bytes: SIZE, status: 'ready' });
});
