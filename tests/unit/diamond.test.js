import { describe, expect, it } from 'vitest';
import { runnerStop, tickItem, todayProgress } from '../../src/core/diamond.js';
import { diamond, heroPanel, navBar, statTile, tag } from '../../src/ui/parts.js';

const labels = (total) => Array.from({ length: total + 1 }, (_, done) => runnerStop(done, total).label);

describe('runnerStop (UIDESIGN.md section 5)', () => {
  it('walks five items: first, second, third, heading home, scored', () => {
    expect(labels(5)).toEqual(['At bat', 'On first', 'On second', 'On third', 'Heading home', 'Run scored!']);
  });
  it('walks four items: first, second, third, scored', () => {
    expect(labels(4)).toEqual(['At bat', 'On first', 'On second', 'On third', 'Run scored!']);
  });
  it('handles one, two and many items', () => {
    expect(labels(1)).toEqual(['At bat', 'Run scored!']);
    expect(labels(2)).toEqual(['At bat', 'On second', 'Run scored!']);
    expect(runnerStop(1, 8).label).toBe('On first');
    expect(runnerStop(7, 8).label).toBe('Heading home');
  });
  it('has no runner when nothing is assigned', () => {
    expect(runnerStop(0, 0)).toEqual({ stop: null, label: '' });
  });
  it('never runs past home or behind the plate on odd input', () => {
    expect(runnerStop(9, 4).stop).toBe(5);
    expect(runnerStop(-1, 4).stop).toBe(0);
    expect(runnerStop('2', '4').stop).toBe(2);
  });
});

describe('diamond', () => {
  it('is one image with a spoken label', () => {
    const html = diamond({ done: 2, total: 4 });
    expect(html).toMatch(/^<svg[^>]* role="img" aria-label="Baseball diamond. Runner: on second."/);
    expect(html.match(/role="img"/g)).toHaveLength(1);
  });
  it('fills the bases the runner has passed and draws the runner', () => {
    const html = diamond({ done: 3, total: 4 });
    expect(html.match(/cz-base is-passed/g)).toHaveLength(2);
    expect(html).toContain('class="cz-runner"');
    expect(html).toContain('data-stop="3"');
  });
  it('fills home when the run scores', () => {
    const html = diamond({ done: 4, total: 4 });
    expect(html).toContain('aria-label="Baseball diamond. Run scored!"');
    expect(html).toContain('cz-home is-passed');
  });
  it('shows no runner on a rest day', () => {
    const html = diamond({ done: 0, total: 0, empty: 'Rest day' });
    expect(html).not.toContain('cz-runner');
    expect(html).toContain('aria-label="Baseball diamond. Rest day."');
  });
});

describe('heroPanel, statTile and tag', () => {
  it('puts the status, the count and the help line beside the diamond, escaped', () => {
    const html = heroPanel({ diamond: diamond({ done: 1, total: 4 }), status: 'On first', count: '1 of 4 drills done', help: '<b>x</b>', runs: '2 runs this week' });
    expect(html).toContain('<p class="cz-hero__status">On first</p>');
    expect(html).toContain('1 of 4 drills done');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).toContain('2 runs this week');
  });
  it('a stat tile is a label over a number, and one may be the headline', () => {
    expect(statTile({ label: 'Minutes', value: 45 })).toBe('<div class="cz-tile"><span class="cz-label">Minutes</span><b>45</b></div>');
    expect(statTile({ label: 'Workouts', value: '2/3', headline: true })).toContain('class="cz-tile is-headline"');
  });
  it('a tag is neutral unless it is a warning', () => {
    expect(tag({ label: 'Planned' })).toBe('<span class="cz-tag">Planned</span>');
    expect(tag({ label: 'Can pitch Fri', warn: true })).toBe('<span class="cz-tag is-warn">Can pitch Fri</span>');
  });
});

describe('navBar', () => {
  it('still refuses a fifth place: the five-tab bar is a recorded exception in the page shell, not a new rule', () => {
    expect(() => navBar([1, 2, 3, 4, 5].map((n) => ({ id: 'p' + n, label: 'P' + n })), 'p1')).toThrow(/3 or 4/);
  });
});

describe('todayProgress and tickItem', () => {
  const T = '2026-01-05';
  const w = (over) => ({ id: 'w1', date: T, status: 'planned', items: [], ...over });
  const items = (...done) => done.map((d, i) => ({ id: 'i' + i, name: 'Drill ' + i, done: d }));

  it('counts the drills in today\'s planned workout', () => {
    const p = todayProgress([w({ items: items(true, false, false) }), w({ id: 'other', date: '2026-01-04', items: items(true) })], T);
    expect([p.done, p.total, p.rows.length]).toEqual([1, 3, 3]);
  });
  it('a finished session with no drill list is a run scored; a planned one is at bat', () => {
    expect(todayProgress([w({ status: 'completed' })], T)).toMatchObject({ done: 1, total: 1, rows: [] });
    expect(todayProgress([w()], T)).toMatchObject({ done: 0, total: 1, rows: [] });
  });
  it('a rest day, or a skipped workout, has nothing to count', () => {
    expect(todayProgress([], T)).toMatchObject({ done: 0, total: 0 });
    expect(todayProgress([w({ status: 'skipped', items: items(false) })], T)).toMatchObject({ done: 0, total: 0 });
  });
  it('ticking the last drill finishes the workout, and unticking takes that back', () => {
    const one = tickItem(w({ items: items(true, false) }), 1, '2026-01-05T15:00:00.000Z');
    expect(one).toMatchObject({ status: 'completed', completedAt: '2026-01-05T15:00:00.000Z', tickedDone: true });
    expect(one).not.toHaveProperty('id');
    const back = tickItem({ ...one, id: 'w1' }, 0, '2026-01-05T15:01:00.000Z');
    expect(back.status).toBe('planned');
    expect(back).not.toHaveProperty('completedAt');
    expect(back).not.toHaveProperty('tickedDone');
  });
  it('unticking never reopens a workout that was finished the long way', () => {
    const done = w({ status: 'completed', completedAt: 'x', items: items(true, true) });
    expect(tickItem(done, 0, 'y').status).toBe('completed');
  });
});
