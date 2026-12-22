/*
 * Parts gallery: every shared part of the "Diamond" design on one page, with
 * sample content, so a part can be looked at and tested on its own.
 * Reference page only; the app does not link to it.
 */
import { header, chip, card, checkRow, primaryButton, navBar } from './parts.js';

const state = {
  mode: 'player',
  place: 'today',
  added: false,
  done: { tee: true },
};

const DRILLS = [
  { id: 'tee', name: 'Tee: stay tall through contact', reps: '3 × 8' },
  { id: 'toss', name: 'Front toss: load on the arm swing', reps: '3 × 10' },
  { id: 'long', name: 'A very long drill name that has to wrap onto a second line on a small phone screen', reps: '2 × 10' },
];

const PLACES = [
  { id: 'today', label: 'Today' },
  { id: 'watch', label: 'Watch' },
  { id: 'progress', label: 'My progress' },
];

function draw() {
  const toggle =
    chip({ label: 'Player', pressed: state.mode === 'player', attrs: { 'data-mode': 'player' } }) +
    chip({ label: 'Coach', pressed: state.mode === 'coach', attrs: { 'data-mode': 'coach' } });

  const rows = DRILLS.map((d) => checkRow({ name: d.name, reps: d.reps, done: !!state.done[d.id], attrs: { 'data-drill': d.id } })).join('');

  document.getElementById('gallery').innerHTML =
    header({ title: 'Shared parts', right: toggle }) +
    `<main class="cz-page">` +
    card({
      title: 'Check rows',
      body: `<p class="cz-caption">Tap a row to mark it done. Tap again to undo.</p><div class="cz-list">${rows}</div>`,
    }) +
    card({
      title: 'Primary button',
      body:
        `<p>One per card. It says what happens, then what happened.</p>` +
        primaryButton({ label: 'Add drills to today', doneLabel: 'Added to today', done: state.added, attrs: { 'data-add': '1' } }),
    }) +
    card({
      title: 'Card',
      body: `<p class="cz-label">Small label</p><p>White, round corners, no outline. Never a card inside a card.</p>`,
    }) +
    `</main>` +
    navBar(PLACES, state.place);
}

document.addEventListener('click', (e) => {
  const mode = e.target.closest('[data-mode]');
  const drill = e.target.closest('[data-drill]');
  const add = e.target.closest('[data-add]');
  const nav = e.target.closest('[data-nav]');
  if (!mode && !drill && !add && !nav) return;
  /* Remember which control had focus, so redrawing does not drop a keyboard user back to the top. */
  const key = mode ? `[data-mode="${mode.dataset.mode}"]` : drill ? `[data-drill="${drill.dataset.drill}"]` : add ? '[data-add]' : `[data-nav="${nav.dataset.nav}"]`;
  if (mode) state.mode = mode.dataset.mode;
  if (drill) state.done[drill.dataset.drill] = !state.done[drill.dataset.drill];
  if (add) state.added = true;
  if (nav) state.place = nav.dataset.nav;
  draw();
  document.querySelector(key)?.focus();
});

draw();
