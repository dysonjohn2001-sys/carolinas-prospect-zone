import fs from 'node:fs';
import { test, expect, openApp, sheet, toast, tab, chip, stat, quickLog } from './fixtures.js';

test.describe('home and workouts', () => {
  test('boots on an empty store with five tabs', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('#nav button')).toHaveCount(5);
    await expect(page.locator('.todaycard h2')).toHaveText('Nothing planned today');
    await expect(stat(page, 0)).toContainText('0/3');
  });

  test('quick log saves a completed workout and updates the week', async ({ page }) => {
    await openApp(page);
    await quickLog(page, { note: 'Felt quick to the ball' });
    await expect(toast(page)).toContainText('Workout logged');
    await expect(page.locator('.sheet')).toHaveCount(0);
    await expect(page.locator('.todaycard h2')).toHaveText('Nice work today');
    await expect(stat(page, 0)).toContainText('1/3');
    await expect(stat(page, 1)).toContainText('30');

    await tab(page, 'workouts').click();
    await page.locator('[data-act=wseg][data-v=history]').click();
    const cards = page.locator('#vb [data-act=wopen]');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Hitting');
    await expect(cards.first()).toContainText('30 min');

    await page.locator('#hq').fill('felt quick');
    await expect(cards).toHaveCount(1);
    await page.locator('#hq').fill('zzz');
    await expect(page.locator('#vb')).toContainText('No matches');
  });

  test('plan, start and finish a workout', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Plan workout', exact: true }).click();
    let s = sheet(page);
    await s.locator('[name=title]').fill('Cage: timing');
    await s.locator('[name=duration]').fill('45');
    await chip(s, 'cats', 'Hitting').click();
    await s.getByRole('button', { name: '+ Custom drill' }).click();
    const row = s.locator('.item').last();
    await row.locator('[name=iname]').fill('Tee work');
    await row.locator('[name=isets]').fill('3');
    await row.locator('[name=ireps]').fill('8');
    await s.getByRole('button', { name: 'Save workout' }).click();
    await expect(toast(page)).toContainText('Workout saved');

    await expect(page.locator('.todaycard h2')).toHaveText('Cage: timing');
    await expect(page.locator('.todaycard')).toContainText('1 drill');
    await page.locator('.todaycard [data-act=start]').click();
    await expect(page.locator('.sheet .shead h2').last()).toHaveText('Workout in progress');
    await page.getByRole('button', { name: 'Mark Tee work done' }).click();
    await page.locator('.sheet [data-act=finish]').click();

    s = sheet(page);
    await expect(page.locator('.sheet .shead h2').last()).toHaveText('Finish workout');
    await expect(chip(s, 'status', 'Completed')).toHaveAttribute('aria-pressed', 'true');
    await s.locator('[name=reflection]').fill('Stayed back well');
    await s.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(toast(page)).toContainText('Workout completed');
    await expect(page.locator('.sheet')).toHaveCount(0);

    await expect(page.locator('.todaycard h2')).toHaveText('Nice work today');
    await expect(stat(page, 0)).toContainText('1/3');
    await expect(stat(page, 2)).toContainText('24');
  });

  test('a planned workout can be marked skipped and deleted', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Plan workout', exact: true }).click();
    let s = sheet(page);
    await s.locator('[name=title]').fill('Light day');
    await s.getByRole('button', { name: 'Save workout' }).click();
    await expect(page.locator('.sheet')).toHaveCount(0);

    await page.locator('.todaycard [data-act=wopen]').click();
    await page.locator('.sheet [data-act=wmark][data-v=skipped]').click();
    await expect(toast(page)).toContainText('Marked skipped');
    await expect(sheet(page).locator('.pill').first()).toHaveText('Skipped');

    await sheet(page).locator('[data-act=wdel]').click();
    await page.locator('#okb').click();
    await expect(toast(page)).toContainText('Workout deleted');
    await expect(page.locator('.sheet')).toHaveCount(0);
    await expect(page.locator('.todaycard h2')).toHaveText('Nothing planned today');
  });
});

test.describe('drill library', () => {
  async function addDrill(page) {
    await tab(page, 'drills').click();
    await page.locator('[data-act=dnew]').click();
    const s = sheet(page);
    await s.locator('[name=name]').fill('Load and stride');
    await chip(s, 'focus', 'Timing').click();
    await s.locator('[name=sets]').fill('3');
    await s.locator('[name=reps]').fill('10');
    await s.locator('[name=cues]').fill('Slow early');
    await s.getByRole('button', { name: 'Save drill' }).click();
    await expect(toast(page)).toContainText('Drill saved');
  }

  test('create, filter, search and delete a drill', async ({ page }) => {
    await openApp(page);
    await addDrill(page);
    const cards = page.locator('#vb [data-act=dopen]');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Load and stride');

    await page.locator('[data-act=dcat][data-v="f:Timing"]').click();
    await expect(cards).toHaveCount(1);
    await page.locator('[data-act=dcat][data-v=fielding]').click();
    await expect(page.locator('#vb')).toContainText('No drills match');
    await page.locator('[data-act=dcat][data-v=all]').click();
    await page.locator('#dq').fill('zzz');
    await expect(page.locator('#vb')).toContainText('No drills match');
    await page.locator('#dq').fill('slow');
    await expect(cards).toHaveCount(1);

    await cards.first().click();
    await expect(sheet(page)).toContainText('Slow early');
    await sheet(page).locator('[data-act=ddel]').click();
    await page.locator('#okb').click();
    await expect(toast(page)).toContainText('Drill deleted');
    await page.locator('#dq').fill('');
    await expect(page.locator('#vb')).toContainText('Your drill library is empty');
  });

  test('a library drill fills a workout row with its sets and reps', async ({ page }) => {
    await openApp(page);
    await addDrill(page);
    await tab(page, 'home').click();
    await page.getByRole('button', { name: 'Plan workout', exact: true }).click();
    await sheet(page).getByRole('button', { name: '+ From drill library' }).click();
    await page.locator('[data-pick]', { hasText: 'Load and stride' }).click();
    const row = sheet(page).locator('.item').last();
    await expect(row.locator('[name=iname]')).toHaveValue('Load and stride');
    await expect(row.locator('[name=isets]')).toHaveValue('3');
    await expect(row.locator('[name=ireps]')).toHaveValue('10');
  });
});

test.describe('training videos', () => {
  test('add a link, catch a duplicate, and import a batch', async ({ page }) => {
    await openApp(page);
    await tab(page, 'videos').click();
    await page.locator('[data-act=vnew]').click();
    let s = sheet(page);
    await s.locator('[name=url]').fill('https://www.youtube.com/watch?v=abc123XYZ_0&t=75s');
    await expect(s.locator('#ui')).toContainText('Detected: YouTube');
    await expect(s.locator('#ui')).toContainText('starts at 1:15');
    await s.locator('[name=title]').fill('Load early');
    await s.getByRole('button', { name: 'Save video' }).click();
    await expect(toast(page)).toContainText('Video saved');
    const cards = page.locator('#vb [data-act=vopen]');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Load early');
    await expect(cards.first()).toContainText('To Watch');

    /* Same video through a short link is recognised as a duplicate. */
    await page.locator('[data-act=vnew]').click();
    s = sheet(page);
    await s.locator('[name=url]').fill('https://youtu.be/abc123XYZ_0');
    await expect(s.locator('#ui')).toContainText('Already in your library');
    await s.getByRole('button', { name: 'Save video' }).click();
    await expect(page.locator('.sheet .shead h2').last()).toHaveText('Are you sure?');
    await sheet(page).getByRole('button', { name: 'Cancel' }).click();
    await sheet(page).locator('[data-act=close]').first().click();
    await expect(cards).toHaveCount(1);

    await page.locator('[data-act=vbatch]').click();
    s = sheet(page);
    await s
      .locator('[name=txt]')
      .fill('https://youtu.be/abc123XYZ_0 Already saved\nhttps://vimeo.com/123456 Front side\nGood for timing at the cage');
    await s.getByRole('button', { name: 'Review before import' }).click();
    await expect(s.locator('#prev')).toContainText('2 found');
    await expect(s.locator('#prev .prev.dup')).toHaveCount(1);
    await expect(s.locator('#prev .prev.dup input[type=checkbox]')).not.toBeChecked();
    await s.locator('[data-imp]').click();
    await expect(toast(page)).toContainText('Imported 1 video');
    await expect(cards).toHaveCount(2);
    await expect(page.locator('#vb')).toContainText('Front side');
  });

  test('rejects something that is not a web link', async ({ page }) => {
    await openApp(page);
    await tab(page, 'videos').click();
    await page.locator('[data-act=vnew]').click();
    const s = sheet(page);
    await s.locator('[name=url]').fill('not a link');
    await expect(s.locator('#ui')).toContainText("doesn't look like a web link");
    await s.getByRole('button', { name: 'Save video' }).click();
    await expect(toast(page)).toContainText('Paste a valid link');
    await expect(page.locator('.sheet')).toHaveCount(1);
  });
});

test.describe('goals and Player mode', () => {
  test('a new goal shows on Home with this week’s progress', async ({ page }) => {
    await openApp(page);
    await tab(page, 'progress').click();
    await page.locator('[data-act=pseg][data-v=goals]').click();
    await page.locator('[data-act=gnew]').click();
    await sheet(page).locator('[name=title]').fill('Three sessions a week');
    await sheet(page).getByRole('button', { name: 'Save goal' }).click();
    await expect(toast(page)).toContainText('Goal saved');
    await tab(page, 'home').click();
    const card = page.locator('#vb [data-act=gopen]');
    await expect(card).toContainText('Three sessions a week');
    await expect(card).toContainText('This week: 0 of 3 sessions');
  });

  test('Player mode hides the tabs, logs practice, and survives a reload', async ({ page }) => {
    await openApp(page);
    await page.locator('.mode [data-v=player]').click();
    await expect(page.locator('body')).toHaveClass(/player/);
    await expect(page.locator('#nav')).toBeHidden();
    await expect(page.locator('.todaycard h2')).toHaveText('No workout today');

    await page.locator('#vb [data-act=quick]').click();
    await expect(page.locator('.sheet .shead h2').last()).toHaveText('Log your practice');
    const s = sheet(page);
    await chip(s, 'cats', 'Hitting').click();
    await s.locator('[name=notes]').fill('Hit line drives');
    await s.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(toast(page)).toContainText('Logged');
    await expect(page.locator('.todaycard h2')).toHaveText('You put in the work today');
    await expect(page.locator('#vb')).toContainText('Hit line drives');

    await page.reload();
    await expect(page.locator('#sync')).toHaveText('All saved');
    await expect(page.locator('.mode [data-v=player]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#vb')).toContainText('Hit line drives');
  });
});

test.describe('saving and exports', () => {
  test('a failed save is flagged, kept, and retried without a duplicate', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => window.__cpz.failWrites(true));
    await quickLog(page);
    await expect(toast(page)).toContainText('Not saved');
    await expect(page.locator('#sync')).toHaveText('1 not saved');
    await expect(page.locator('.sheet')).toHaveCount(1);
    await sheet(page).locator('[data-act=close]').first().click();
    await expect(page.locator('.todaycard h2')).toHaveText('Nothing planned today');

    await page.evaluate(() => window.__cpz.failWrites(false));
    await page.locator('#sync').click();
    await expect(sheet(page)).toContainText('Not saved: test outage');
    await sheet(page).getByRole('button', { name: 'Retry now' }).click();
    await expect(toast(page)).toContainText('All saved');
    await expect(page.locator('#sync')).toHaveText('All saved');
    await expect(page.locator('.todaycard h2')).toHaveText('Nice work today');

    await tab(page, 'workouts').click();
    await page.locator('[data-act=wseg][data-v=history]').click();
    await expect(page.locator('#vb [data-act=wopen]')).toHaveCount(1);
  });

  test('weekly target and file exports', async ({ page }) => {
    await openApp(page);
    await quickLog(page, { note: 'Export me, "quoted"' });
    await expect(page.locator('.sheet')).toHaveCount(0);

    await page.locator('#gearBtn').click();
    let s = sheet(page);
    await chip(s, 'tgt', 4).click();
    await expect(toast(page)).toContainText('Target set to 4 a week');

    let [dl] = await Promise.all([page.waitForEvent('download'), s.locator('[data-x=wcsv]').click()]);
    expect(dl.suggestedFilename()).toMatch(/workouts-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('date,title,status,categories,duration_min');
    expect(csv).toContain('"Export me, ""quoted"""');

    [dl] = await Promise.all([page.waitForEvent('download'), s.locator('[data-x=all]').click()]);
    expect(dl.suggestedFilename()).toMatch(/backup-\d{4}-\d{2}-\d{2}\.json$/);
    const backup = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    expect(backup.timeZone).toBe('America/New_York');
    for (const k of ['workouts', 'drills', 'videos', 'goals', 'journal', 'meta']) expect(Array.isArray(backup[k])).toBe(true);
    expect(backup.workouts).toHaveLength(1);

    await s.locator('[data-act=close]').first().click();
    await expect(stat(page, 0)).toContainText('1/4');
  });
});
