import { test, expect, openApp, sheet, toast, tab, chip, CLIP } from './fixtures.js';

async function openClips(page) {
  await tab(page, 'progress').click();
  await page.locator('[data-act=pseg][data-v=clips]').click();
}

async function uploadClip(page, title = 'Tee swing') {
  await openClips(page);
  await page.getByRole('button', { name: '+ Add a clip without analysis' }).click();
  const s = sheet(page);
  await expect(chip(s, 'src', 'Upload a video')).toHaveAttribute('aria-pressed', 'true');
  await s.locator('[name=file]').setInputFiles(CLIP);
  await expect(s.locator('#big')).toContainText('uploads as is');
  await s.locator('[name=title]').fill(title);
  await s.getByRole('button', { name: 'Save clip' }).click();
  await expect(toast(page)).toContainText('Clip saved');
  await expect(page.locator('.sheet')).toHaveCount(0);
}

const videoReady = (page) =>
  expect
    .poll(() => sheet(page).locator('video').first().evaluate((v) => v.readyState >= 1 && v.duration > 0), { timeout: 15_000 })
    .toBe(true);

test.describe('clips and the video coach', () => {
  test('an uploaded clip is saved, plays back, and survives a reload', async ({ page }) => {
    await openApp(page);
    await uploadClip(page);
    await expect(page.locator('#vb')).toContainText('Tee swing');

    await page.locator('#vb [data-act=jopen]').click();
    await videoReady(page);

    await page.reload();
    await expect(page.locator('#sync')).toHaveText('All saved');
    await openClips(page);
    await page.locator('#vb [data-act=jopen]').click();
    await videoReady(page);
  });

  test('a review renders, adds its drill to the library, and plans a workout', async ({ page }) => {
    await openApp(page);
    await uploadClip(page);
    await page.locator('#vb [data-act=jopen]').click();
    await sheet(page).locator('[data-act=jan]').click();

    const s = sheet(page);
    await expect(page.locator('.sheet .shead h2').last()).toHaveText('Video coach');
    await chip(s, 'n', '6 frames').click();
    await s.getByRole('button', { name: 'Analyze', exact: true }).click();

    await expect(s.locator('#ares')).toContainText("Coach's read", { timeout: 25_000 });
    await expect(toast(page)).toContainText('Analysis saved to the clip');
    await expect(s.locator('#ast figure')).toHaveCount(6);
    await expect(s.locator('#ares')).toContainText('Stay tall through contact');
    await expect(s.locator('#ares')).toContainText('Demo tee drill');
    await expect(s.locator('#ares')).toContainText('low confidence');
    expect(await page.evaluate(() => window.__cpzLastReview.images)).toBe(6);

    await s.locator('#ares [data-act=adrill]').click();
    await expect(toast(page)).toContainText('Added to drill library');

    await s.locator('#ares [data-act=aplan]').click();
    await page.locator('#okb').click();
    await expect(toast(page)).toContainText('Workout planned for today');
    await expect(page.locator('.sheet')).toHaveCount(1);
    await expect(sheet(page)).toContainText('Video coach: Stay tall through contact');
    await expect(sheet(page)).toContainText('Demo tee drill');

    await sheet(page).locator('[data-act=close]').first().click();
    await tab(page, 'drills').click();
    await expect(page.locator('#vb [data-act=dopen]')).toHaveCount(1);
  });

  test('a linked clip opens outside the app and cannot be analyzed', async ({ page }) => {
    await openApp(page);
    await openClips(page);
    await page.getByRole('button', { name: '+ Add a clip without analysis' }).click();
    const s = sheet(page);
    await chip(s, 'src', 'Paste a link').click();
    await s.locator('[name=url]').fill('https://www.youtube.com/watch?v=abc123XYZ_0');
    await s.locator('[name=title]').fill('Game at-bat');
    await s.getByRole('button', { name: 'Save clip' }).click();
    await expect(toast(page)).toContainText('Clip saved');

    await page.locator('#vb [data-act=jopen]').click();
    const link = sheet(page).getByRole('link', { name: /Open video/ });
    await expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=abc123XYZ_0');
    await expect(link).toHaveAttribute('rel', 'noopener');
    await expect(sheet(page)).toContainText("Linked videos can't be analyzed");
  });

  test('deleting a clip removes it', async ({ page }) => {
    await openApp(page);
    await uploadClip(page, 'Delete me');
    await page.locator('#vb [data-act=jopen]').click();
    await sheet(page).locator('[data-act=jdel]').click();
    await page.locator('#okb').click();
    await expect(toast(page)).toContainText('Clip deleted');
    await expect(page.locator('#vb')).not.toContainText('Delete me');
  });
});
