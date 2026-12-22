import { describe, expect, it } from 'vitest';
import { header, chip, card, checkRow, primaryButton, navBar } from '../../src/ui/parts.js';

const EVIL = `<img src=x onerror="alert('x')">`;
const SAFE = '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;';

describe('chip', () => {
  it('is a real button that says whether it is selected', () => {
    expect(chip({ label: 'Player', pressed: true })).toBe('<button type="button" class="cz-chip" aria-pressed="true">Player</button>');
    expect(chip({ label: 'Coach' })).toContain('aria-pressed="false"');
  });
  it('escapes its label and its extra attributes', () => {
    const html = chip({ label: EVIL, attrs: { 'data-v': '"><script>' } });
    expect(html).toContain(SAFE);
    expect(html).toContain('data-v="&quot;&gt;&lt;script&gt;"');
    expect(html).not.toContain('<script>');
  });
  it('refuses an attribute name that is not a plain name', () => {
    expect(() => chip({ label: 'x', attrs: { 'onclick="x" data-y': '1' } })).toThrow(/attribute/);
    expect(() => chip({ label: 'x', attrs: { onclick: 'alert(1)' } })).toThrow(/attribute/);
  });
});

describe('checkRow', () => {
  it('is one full-width button holding the mark, the name and the reps', () => {
    const html = checkRow({ name: 'Tee work', reps: '3 × 8', done: false });
    expect(html).toMatch(/^<button type="button" class="cz-row" aria-pressed="false">/);
    expect(html).toContain('<span class="cz-row__name">Tee work</span>');
    expect(html).toContain('<span class="cz-row__reps">3 × 8</span>');
    expect(html).toContain('aria-hidden="true"');
  });
  it('shows done through aria-pressed, not through color alone', () => {
    expect(checkRow({ name: 'Tee work', done: true })).toContain('aria-pressed="true"');
  });
  it('leaves the reps out when there are none, and escapes the rest', () => {
    const html = checkRow({ name: EVIL });
    expect(html).not.toContain('cz-row__reps');
    expect(html).toContain(SAFE);
  });
});

describe('primaryButton', () => {
  it('shows the action, then flips to the past-tense label once done', () => {
    expect(primaryButton({ label: 'Add drills to today', doneLabel: 'Added to today' })).toBe(
      '<button type="button" class="cz-btn">Add drills to today</button>',
    );
    expect(primaryButton({ label: 'Add drills to today', doneLabel: 'Added to today', done: true })).toBe(
      '<button type="button" class="cz-btn is-done">Added to today</button>',
    );
  });
  it('escapes its label', () => expect(primaryButton({ label: EVIL })).toContain(SAFE));
});

describe('card', () => {
  it('wraps already-built content under an escaped title', () => {
    const html = card({ title: EVIL, body: '<p>Built by the caller</p>' });
    expect(html).toContain(`<h2 class="cz-card__title">${SAFE}</h2>`);
    expect(html).toContain('<p>Built by the caller</p>');
    expect(html).toMatch(/^<section class="cz-card">/);
  });
  it('works without a title', () => expect(card({ body: '<p>x</p>' })).not.toContain('cz-card__title'));
});

describe('header', () => {
  it('puts the small label over the screen title, with controls at the right', () => {
    const html = header({ title: 'Today', right: chip({ label: 'Player', pressed: true }) });
    expect(html).toContain('<p class="cz-label">Prospect Zone</p>');
    expect(html).toContain('<h1>Today</h1>');
    expect(html).toContain('<div class="cz-header__right"><button');
  });
  it('escapes the label and the title', () => {
    const html = header({ label: EVIL, title: EVIL });
    expect(html.split(SAFE)).toHaveLength(3);
  });
});

describe('navBar', () => {
  const items = [
    { id: 'today', label: 'Today' },
    { id: 'watch', label: 'Watch' },
    { id: 'progress', label: 'My progress' },
  ];
  it('marks the current place for assistive technology', () => {
    const html = navBar(items, 'watch');
    expect(html).toMatch(/^<nav class="cz-nav" aria-label="Main">/);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('<button type="button" data-nav="watch" aria-current="page">Watch</button>');
    expect(html).toContain('<button type="button" data-nav="today">Today</button>');
  });
  it('holds three or four places, never more', () => {
    expect(() => navBar([...items, { id: 'a', label: 'A' }, { id: 'b', label: 'B' }], 'today')).toThrow(/3 or 4/);
    expect(() => navBar(items.slice(0, 2), 'today')).toThrow(/3 or 4/);
  });
  it('escapes labels and ids', () => {
    const html = navBar([{ id: '"x', label: EVIL }, ...items.slice(0, 2)], 'today');
    expect(html).toContain(SAFE);
    expect(html).toContain('data-nav="&quot;x"');
  });
});
