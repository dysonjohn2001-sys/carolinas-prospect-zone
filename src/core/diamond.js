/*
 * Where the runner stands (UIDESIGN.md section 5). Each finished item of
 * today's work counts once.
 *
 *   stop 0 at bat · 1 first · 2 second · 3 third · 4 heading home · 5 run scored
 *   stop null: nothing assigned, so there is no runner
 */
const LABELS = ['At bat', 'On first', 'On second', 'On third', 'Heading home', 'Run scored!'];

export function runnerStop(done, total) {
  const t = Math.max(0, Math.floor(Number(total) || 0));
  if (!t) return { stop: null, label: '' };
  const d = Math.min(t, Math.max(0, Math.floor(Number(done) || 0)));
  const stop = d === 0 ? 0 : d === t ? 5 : Math.ceil((d / t) * 4);
  return { stop, label: LABELS[stop] };
}

/*
 * Today's work for the diamond.
 *
 *   rows   the drills to tick: from today's planned workouts, or from a finished one when nothing is still planned
 *   done, total   what the runner goes by
 *
 * A day with a session but no drill list still counts: a finished session is a
 * run scored, and a planned one puts the runner at bat. Nothing at all means
 * total 0, and the diamond shows no runner.
 */
const finished = (w) => w.status === 'completed' || w.status === 'modified';

export function todayProgress(workouts, today) {
  const mine = workouts.filter((w) => w.date === today && w.status !== 'skipped');
  const withItems = mine.filter((w) => (w.items || []).length);
  const planned = withItems.filter((w) => w.status === 'planned');
  const rows = (planned.length ? planned : withItems).flatMap((w) => w.items.map((item, index) => ({ workout: w, item, index })));
  if (rows.length) return { rows, done: rows.filter((r) => r.item.done).length, total: rows.length };
  if (mine.some(finished)) return { rows, done: 1, total: 1 };
  if (mine.some((w) => w.status === 'planned')) return { rows, done: 0, total: 1 };
  return { rows, done: 0, total: 0 };
}

/* Tick or untick one drill. Finishing the last one finishes the workout; unticking takes that back. Returns the record to save. */
export function tickItem(workout, index, nowISO) {
  const items = (workout.items || []).map((it, i) => (i === index ? { ...it, done: !it.done } : it));
  const doc = { ...workout, items, updatedAt: nowISO };
  delete doc.id;
  const all = items.length > 0 && items.every((it) => it.done);
  if (all && workout.status === 'planned') {
    doc.status = 'completed';
    doc.completedAt = nowISO;
    doc.tickedDone = true;
  } else if (!all && workout.tickedDone) {
    doc.status = 'planned';
    delete doc.completedAt;
    delete doc.tickedDone;
  }
  return doc;
}
