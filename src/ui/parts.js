/*
 * Shared parts of the "Diamond" design, as functions that return HTML.
 * Styles are in src/styles/parts.css. Every piece of text passed in is escaped
 * here; only `body` and `right` take ready-made HTML, built from these parts.
 *
 * Every screen is built from these.
 */
import { runnerStop } from '../core/diamond.js';
import { esc } from '../core/dom.js';

const ATTR_NAME = /^(data|aria)-[a-z][a-z0-9-]*$|^(id|name|value|title|disabled|maxlength|autocomplete|autocapitalize|inputmode)$/;

/* Extra attributes for a part. Only data-*, aria-* and a few plain names; never event handlers. */
function attrText(attrs = {}) {
  return Object.entries(attrs)
    .map(([k, v]) => {
      if (!ATTR_NAME.test(k)) throw new Error(`Not an allowed attribute name: ${k}`);
      return ` ${k}="${esc(v)}"`;
    })
    .join('');
}

const TICK =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';

/* Small label over the screen title; controls (usually chips) at the right. */
export function header({ label = 'Prospect Zone', title, right = '' }) {
  return `<header class="cz-header"><div><p class="cz-label">${esc(label)}</p><h1>${esc(title)}</h1></div>${right ? `<div class="cz-header__right">${right}</div>` : ''}</header>`;
}

/* Toggle or filter. Selected is a filled background as well as aria-pressed. */
export function chip({ label, pressed = false, attrs }) {
  return `<button type="button" class="cz-chip" aria-pressed="${pressed ? 'true' : 'false'}"${attrText(attrs)}>${esc(label)}</button>`;
}

/* White card. `body` is HTML built by the caller from other parts. Never nest cards. */
export function card({ title = '', body = '' }) {
  return `<section class="cz-card">${title ? `<h2 class="cz-card__title">${esc(title)}</h2>` : ''}${body}</section>`;
}

/* One drill or task. The whole row is the button; done shows a tick as well as a fill. */
export function checkRow({ name, reps = '', done = false, attrs }) {
  return `<button type="button" class="cz-row" aria-pressed="${done ? 'true' : 'false'}"${attrText(attrs)}><span class="cz-row__mark">${TICK}</span><span class="cz-row__name">${esc(name)}</span>${reps ? `<span class="cz-row__reps">${esc(reps)}</span>` : ''}</button>`;
}

/* Says what happens ("Add drills to today"), then what happened ("Added to today"). */
export function primaryButton({ label, doneLabel = '', done = false, attrs }) {
  return `<button type="button" class="cz-btn${done ? ' is-done' : ''}"${attrText(attrs)}>${esc(done && doneLabel ? doneLabel : label)}</button>`;
}

/* A quiet second action under a card. With `href` it is a link inside the app or to an https page. */
export function textLink({ label, href = '', attrs }) {
  if (!href) return `<button type="button" class="cz-link"${attrText(attrs)}>${esc(label)}</button>`;
  if (!/^(https:\/\/|[?#]|\.\/)/.test(href)) throw new Error('A text link goes to this app or to an https address');
  return `<a class="cz-link" href="${esc(href)}"${attrText(attrs)}>${esc(label)}</a>`;
}

/* Small links at the foot of a screen, such as Privacy and Terms. Each one is still a 44px target. */
export function footerLinks(items) {
  return `<nav class="cz-foot" aria-label="About this app">${items.map((i) => textLink({ label: i.label, href: i.href })).join('')}</nav>`;
}

/* One labelled text input. The label is a real label, so tapping it focuses the input. */
export function field({ label, name, value = '', hint = '', attrs }) {
  return `<label class="cz-field"><span class="cz-label">${esc(label)}</span><input class="cz-input" type="text" name="${esc(name)}" value="${esc(value)}"${attrText(attrs)}>${hint ? `<span class="cz-caption">${esc(hint)}</span>` : ''}</label>`;
}

/* Something went wrong: one sentence, and `body` holds the one button that tries again. Never red. */
export function noticeCard({ text, body = '' }) {
  return `<section class="cz-notice" role="alert"><p>${esc(text)}</p>${body}</section>`;
}

/* A card standing in for content that is on its way: sky blocks where the words will be. */
export function loadingCard({ label = 'Loading', lines = 2 } = {}) {
  const n = Math.max(1, Math.min(6, lines));
  return `<section class="cz-card" role="status" aria-label="${esc(label)}"><span class="cz-block cz-block--title"></span>${'<span class="cz-block"></span>'.repeat(n - 1)}<span class="cz-block cz-block--short"></span></section>`;
}

/* A slim gold strip under the header: one short sentence, such as the offline notice. */
export function strip(text) {
  return `<p class="cz-strip" role="status">${esc(text)}</p>`;
}

/* A small pill. Gold only for a warning; the words always say what the color means. */
export function tag({ label, warn = false }) {
  return `<span class="cz-tag${warn ? ' is-warn' : ''}">${esc(label)}</span>`;
}

/* A label over a number. At most one tile on a screen is the headline. */
export function statTile({ label, value, headline = false }) {
  return `<div class="cz-tile${headline ? ' is-headline' : ''}"><span class="cz-label">${esc(label)}</span><b>${esc(value)}</b></div>`;
}

/* A button that shows only a line icon. `label` is what a screen reader says; `icon` is SVG made here, not by a caller's data. */
export function iconButton({ label, icon, attrs }) {
  return `<button type="button" class="cz-icon" aria-label="${esc(label)}"${attrText(attrs)}>${icon}</button>`;
}

export const ICONS = {
  gear: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>',
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  close: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  tick: TICK,
};

/*
 * The diamond (UIDESIGN.md section 5): one image with a spoken label. A passed
 * base is filled; the runner is the gold circle. With nothing assigned there
 * is no runner and `empty` says why ("Rest day").
 */
const STOPS = [
  [90, 150],
  [150, 90],
  [90, 30],
  [30, 90],
  [60, 120],
  [90, 150],
];
const SPOKEN = ['Runner: at bat.', 'Runner: on first.', 'Runner: on second.', 'Runner: on third.', 'Runner: heading home.', 'Run scored!'];
export function diamond({ done = 0, total = 0, empty = 'Nothing assigned today' } = {}) {
  const { stop } = runnerStop(done, total);
  const spoken = stop === null ? `${empty}.` : SPOKEN[stop];
  const passed = (n) => (stop !== null && stop > n ? ' is-passed' : '');
  const base = (n, [x, y]) => `<rect class="cz-base${passed(n)}" x="${x - 9}" y="${y - 9}" width="18" height="18" rx="3" transform="rotate(45 ${x} ${y})"/>`;
  const runner = stop === null ? '' : `<g class="cz-runner" style="transform:translate(${STOPS[stop][0]}px,${STOPS[stop][1]}px)"><circle r="11"/></g>`;
  return (
    `<svg class="cz-diamond" viewBox="0 0 180 180" width="180" height="180" role="img" aria-label="Baseball diamond. ${esc(spoken)}" data-stop="${stop === null ? '' : stop}">` +
    `<path class="cz-infield" d="M90 150L150 90 90 30 30 90z"/>` +
    base(1, STOPS[1]) +
    base(2, STOPS[2]) +
    base(3, STOPS[3]) +
    `<path class="cz-home${stop === 5 ? ' is-passed' : ''}" d="M80 144h20v8l-10 9-10-9z"/>` +
    runner +
    `</svg>`
  );
}

/* The one hero on Today: the diamond at left, where the runner is and what is left at right. */
export function heroPanel({ diamond: picture, status, count = '', help = '', runs = '' }) {
  const line = (cls, text) => (text ? `<p class="cz-hero__${cls}">${esc(text)}</p>` : '');
  return `<section class="cz-hero">${picture}<div class="cz-hero__text"><p class="cz-hero__status">${esc(status)}</p>${line('count', count)}${line('help', help)}${line('runs', runs)}</div></section>`;
}

/* Floating nav bar: three or four places, never more. */
export function navBar(items, current) {
  if (!Array.isArray(items) || items.length < 3 || items.length > 4) throw new Error('The nav bar holds 3 or 4 places');
  return `<nav class="cz-nav" aria-label="Main">${items
    .map((i) => `<button type="button" data-nav="${esc(i.id)}"${i.id === current ? ' aria-current="page"' : ''}>${esc(i.label)}</button>`)
    .join('')}</nav>`;
}
