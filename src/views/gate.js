/*
 * The screens shown before the app opens, built from the shared "Diamond"
 * parts: sign in, loading, first-time team set-up, not on a team yet, and
 * the error and offline states. Nothing here shows any team data.
 *
 *   showGate('signin', { onSignIn, notice, invited })
 *   showGate('setup',  { email, onSetup, onSignOut })
 *   hideGate()
 */
import { $, esc } from '../core/dom.js';
import { card, field, footerLinks, header, loadingCard, noticeCard, primaryButton, textLink } from '../ui/parts.js';

let handlers = {};
let wired = false;

const page = (title, body, strip = '') => `${header({ title })}${strip}<main class="cz-page">${body}</main>`;
/* The privacy page and the terms, linked from the first screen anyone sees. */
const LEGAL = footerLinks([
  { label: 'Privacy', href: './privacy' },
  { label: 'Terms of service', href: './service' },
]);
const signOutLink = () => textLink({ label: 'Sign out', attrs: { 'data-gate': 'signout' } });

const SCREENS = {
  loading: () => page('One moment', loadingCard({ label: 'Loading your team' }) + loadingCard({ label: 'Loading your team', lines: 3 })),

  signin: ({ notice = '', invited = false }) =>
    page(
      invited ? "You're invited" : 'Sign in',
      (notice ? noticeCard({ text: notice }) : '') +
        card({
          title: invited ? 'Join your team' : 'Coaches and parents',
          body:
            `<p>${invited ? 'Sign in with Google to join your team.' : 'Sign in with your Google account to open your team.'}</p>` +
            primaryButton({ label: 'Sign in with Google', attrs: { 'data-gate': 'signin' } }) +
            `<p class="cz-caption">Players don't sign in. A parent opens Player mode for them.</p>`,
        }) +
        textLink({ label: 'See the demo', href: '?demo' }) +
        `<p class="cz-caption cz-center">Carolinas Prospect Zone is a private team app. You need an invite from your head coach.</p>` +
        LEGAL,
    ),

  setup: ({ email = '', notice = '', values = {} }) =>
    page(
      'Set up your team',
      (notice ? noticeCard({ text: 'Not saved yet. ' + notice }) : '') +
        card({
          title: 'Your team and first player',
          body:
            field({ label: 'Team name', name: 'teamName', value: values.teamName || '', attrs: { maxlength: '60', autocomplete: 'off' } }) +
            field({ label: "Player's first name", name: 'playerFirstName', value: values.playerFirstName || '', attrs: { maxlength: '30', autocomplete: 'off' } }) +
            field({
              label: 'Last initial',
              name: 'playerLastInitial',
              value: values.playerLastInitial || '',
              hint: 'Only a first name and one initial are kept for a player.',
              attrs: { maxlength: '1', autocomplete: 'off', autocapitalize: 'characters' },
            }) +
            primaryButton({ label: 'Create team', attrs: { 'data-gate': 'setup' } }),
        }) +
        `<p class="cz-caption cz-center">Signed in as ${esc(email)}</p>` +
        signOutLink(),
    ),

  noaccess: ({ email = '', notice = '' }) =>
    page(
      'Not on a team yet',
      (notice ? noticeCard({ text: notice }) : '') +
        card({
          title: 'Ask for an invite',
          body:
            `<p>You're signed in as <b>${esc(email)}</b>, but this account isn't on a team yet.</p>` +
            `<p>Ask your head coach for an invite link, then open it on this phone.</p>` +
            primaryButton({ label: 'Check again', attrs: { 'data-gate': 'retry' } }),
        }) +
        signOutLink(),
    ),

  error: ({ message = '', offline = false }) =>
    page(
      offline ? "Can't connect" : 'Something went wrong',
      noticeCard({ text: message, body: primaryButton({ label: 'Try again', attrs: { 'data-gate': 'retry' } }) }),
      offline ? '<p class="cz-strip" role="status">Offline. Check your connection, then try again.</p>' : '',
    ),
};

function busy(button, label) {
  button.disabled = true;
  button.textContent = label;
}

async function act(button) {
  const what = button.dataset.gate;
  if (what === 'signin') {
    busy(button, 'Opening Google…');
    try {
      await handlers.onSignIn();
    } catch {
      showGate('signin', { ...handlers, notice: "Sign-in couldn't start in this browser. Please try again." });
    }
  }
  if (what === 'retry') {
    busy(button, 'Checking…');
    handlers.onRetry();
  }
  if (what === 'signout') handlers.onSignOut();
  if (what === 'setup') {
    const el = $('#gate');
    const values = Object.fromEntries(['teamName', 'playerFirstName', 'playerLastInitial'].map((n) => [n, $(`[name=${n}]`, el).value.trim()]));
    busy(button, 'Saving…');
    const problem = await handlers.onSetup(values);
    if (problem) showGate('setup', { ...handlers, notice: problem, values });
  }
}

export function showGate(state, options = {}) {
  const el = $('#gate');
  handlers = options;
  if (!wired) {
    wired = true;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-gate]');
      if (b && !b.disabled) act(b);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !e.target.matches('.cz-input')) return;
      e.preventDefault();
      const b = $('[data-gate=setup]', el);
      if (b && !b.disabled) act(b);
    });
  }
  document.body.classList.add('gated');
  el.dataset.state = state;
  el.innerHTML = SCREENS[state](options);
  el.hidden = false;
  /* The screen was replaced, so put keyboard and screen-reader focus on its title. */
  const heading = $('h1', el);
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}

export function hideGate() {
  const el = $('#gate');
  el.hidden = true;
  el.innerHTML = '';
  delete el.dataset.state;
  document.body.classList.remove('gated');
}
