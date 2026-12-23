/*
 * "Bring in a backup": a coach picks the old app's full backup, sees what is in
 * it, and brings it in. Reading and mapping happen in src/core/backup.js; this
 * file shows the plan, sends each record through the store, and then counts
 * what the server holds. Every record keeps its id, so a second run replaces
 * the same records and adds nothing.
 */
import { planImport } from '../core/backup.js';
import { COLLS } from '../core/constants.js';
import { $ } from '../core/dom.js';
import { openSheet } from '../core/sheets.js';
import { S } from '../core/state.js';
import { P, db } from '../store/services.js';
import { card, noticeCard, primaryButton } from '../ui/parts.js';

const NAMES = { workouts: 'Workouts', drills: 'Drills', videos: 'Videos', goals: 'Goals', journal: 'Clips', meta: 'Settings' };
const MAX_FILE_BYTES = 20 * 1024 * 1024;

const countRows = (counts, held) =>
  `<dl class="cz-counts">${COLLS.map((c) => `<div><dt>${NAMES[c]}</dt><dd data-count="${c}">${held ? `${held[c]} of ${counts[c]}` : counts[c]}</dd></div>`).join('')}</dl>`;

const leftNote = (left) =>
  left.length
    ? `<p class="cz-caption" data-left="${left.length}">${left.length === 1 ? '1 clip has' : `${left.length} clips have`} no notes or review, and video files aren't in a backup, so ${left.length === 1 ? 'it is' : 'they are'} left out. Upload ${left.length === 1 ? 'that video' : 'those videos'} again from the phone.</p>`
    : '';

export function importSheet() {
  let plan = null;
  let busy = false;
  const sh = openSheet(
    'Bring in a backup',
    card({
      title: 'Choose the backup file',
      body:
        `<p>In the old app, open Settings and tap Full backup (.json). Then choose that file here.</p>` +
        `<label class="cz-field"><span class="cz-label">Backup file</span><input class="cz-input" type="file" name="backup" accept="application/json,.json"></label>` +
        `<p class="cz-caption">A record already here with the same id is replaced by the backup's copy. Nothing else is changed.</p>`,
    }) + `<div id="imp" class="cz-list" style="margin-top:12px" aria-live="polite"></div>`,
    { sticky: true },
  );
  const out = $('#imp', sh.body);
  const show = (html) => {
    out.innerHTML = html;
  };

  $('[name=backup]', sh.body).addEventListener('change', async (e) => {
    plan = null;
    const file = e.target.files[0];
    if (!file) return show('');
    if (file.size > MAX_FILE_BYTES) return show(noticeCard({ text: "That file is too large to be a backup. Choose the full backup (.json) from the old app." }));
    let text;
    try {
      text = await file.text();
    } catch {
      return show(noticeCard({ text: "That file couldn't be read. Try choosing it again." }));
    }
    const p = planImport(text);
    if (!p.ok) return show(noticeCard({ text: p.message }));
    plan = p;
    show(card({ title: 'Ready to bring in', body: countRows(p.counts) + leftNote(p.left) + primaryButton({ label: `Bring in ${p.total} records`, attrs: { 'data-imp': 'go' } }) }));
  });

  out.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-imp=go]') || !plan || busy) return;
    if (!db) return show(noticeCard({ text: "Storage isn't connected yet. Try again in a moment." }));
    busy = true;
    const p = plan;
    let sent = 0;
    const progress = () =>
      show(card({ title: 'Bringing in your records', body: `<p role="status" data-imp="progress">${sent} of ${p.total} saved…</p><p class="cz-caption">Keep this screen open until it finishes.</p>` }));
    progress();
    try {
      for (const r of p.records) {
        await db.collection(P(r.coll)).doc(r.id).set(r.data);
        sent++;
        if (sent % 5 === 0 || sent === p.total) progress();
      }
      if (db.refresh) await db.refresh();
      await new Promise((done) => setTimeout(done, 50));
    } catch (err) {
      busy = false;
      const why = err && err.status ? err.message || 'The server refused a record.' : 'Check your connection.';
      return show(
        noticeCard({
          text: `Not saved yet. ${sent} of ${p.total} records are in. ${why} Then try again: records already in are not doubled.`,
          body: primaryButton({ label: 'Try again', attrs: { 'data-imp': 'go' } }),
        }),
      );
    }
    busy = false;
    /* Count what the server now holds for the ids in the backup. */
    const held = Object.fromEntries(COLLS.map((c) => [c, p.records.filter((r) => r.coll === c && S[c].has(r.id)).length]));
    const all = COLLS.every((c) => held[c] === p.counts[c]);
    plan = all ? null : p;
    show(
      all
        ? card({ title: `All ${p.total} records are in`, body: countRows(p.counts, held) + leftNote(p.left) + primaryButton({ label: 'Bring in', doneLabel: 'Brought in', done: true, attrs: { 'data-imp': 'done', disabled: '' } }) })
        : noticeCard({ text: 'Some records did not arrive. The counts below show what is in.', body: countRows(p.counts, held) + primaryButton({ label: 'Try again', attrs: { 'data-imp': 'go' } }) }),
    );
  });
  return sh;
}
