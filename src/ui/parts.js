/*
 * Shared parts of the "Diamond" design, as functions that return HTML.
 * Styles are in src/styles/parts.css. Every piece of text passed in is escaped
 * here; only `body` and `right` take ready-made HTML, built from these parts.
 *
 * New screens are built from these. Existing screens move onto them in Sprint 2.
 */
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

/* Floating nav bar: three or four places, never more. */
export function navBar(items, current) {
  if (!Array.isArray(items) || items.length < 3 || items.length > 4) throw new Error('The nav bar holds 3 or 4 places');
  return `<nav class="cz-nav" aria-label="Main">${items
    .map((i) => `<button type="button" data-nav="${esc(i.id)}"${i.id === current ? ' aria-current="page"' : ''}>${esc(i.label)}</button>`)
    .join('')}</nav>`;
}
