/* Today: the diamond, today's drills, this week, goals and recent videos. */
import { isDone } from '../core/constants.js';
import { addDays, fmtD, todayStr, wkStart } from '../core/dates.js';
import { todayProgress } from '../core/diamond.js';
import { esc } from '../core/dom.js';
import { byDate, list, settings } from '../core/state.js';
import { rangeStats } from '../core/stats.js';
import { statTile, tag } from '../ui/parts.js';
import { catLine, goalCard, todayHero, todayRows, vCard, weekDots } from './cards.js';
import { VIEWS } from './render.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/* The card under the diamond: today's planned workout, a pat on the back, or the one button that plans a day. */
function todayCard(today, next) {
  if (next) {
    const line = [catLine(next), next.duration ? next.duration + ' min' : '', (next.items || []).length ? plural(next.items.length, 'drill') : ''].filter(Boolean).join(' · ');
    return `<section class="card todaycard"><h2>${esc(next.title || catLine(next) || 'Workout')}</h2>${line ? `<p class="meta">${esc(line)}</p>` : ''}
      <button class="btn p big" style="margin-top:10px" data-act="start" data-id="${esc(next.id)}">Start workout</button>
      <button class="link" data-act="wopen" data-id="${esc(next.id)}">View plan</button></section>`;
  }
  const done = today.filter(isDone).length;
  if (done) {
    return `<section class="card todaycard"><h2>Nice work today</h2><p class="meta">${plural(done, 'session')} logged. Rest and recovery count too.</p>
      <button class="btn big" style="margin-top:10px" data-act="quick">Log another</button></section>`;
  }
  return `<section class="card todaycard"><h2>Nothing planned today</h2><p class="meta">Plan a session, log one you already did, or enjoy a rest day.</p>
    <button class="btn p big" style="margin-top:10px" data-act="wnew">Plan today's workout</button></section>`;
}

VIEWS.home = {
  body() {
    const t = todayStr();
    const ws = wkStart(t);
    const st = rangeStats(ws, addDays(ws, 6));
    const tgt = settings().weeklyTarget || 3;
    const today = list('workouts')
      .filter((w) => w.date === t)
      .sort(byDate);
    const next = today.find((w) => w.status === 'planned');
    const progress = todayProgress(today, t);
    const goals = list('goals').filter((g) => g.active !== false);
    const vids = list('videos')
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 4);
    return `${todayHero(progress, { sessions: st.sessions, target: tgt })}
 ${todayRows(progress, "Today's drills")}
 ${todayCard(today, next)}
 <div class="grid2"><button class="btn big" data-act="quick">Log a workout</button><button class="btn big" data-act="wnew">Plan workout</button></div>
 <button class="btn big w" style="margin-top:10px" data-act="vcoach">Video coach: analyze a clip</button>
 <div class="sec"><h2>This week</h2><span class="muted small">${esc(fmtD(ws, { month: 'short', day: 'numeric' }))} – ${esc(fmtD(addDays(ws, 6), { month: 'short', day: 'numeric' }))}</span></div>
 <div class="cz-tiles">${statTile({ label: 'Workouts', value: `${st.sessions}/${tgt}`, headline: true })}${statTile({ label: 'Minutes', value: st.min })}${statTile({ label: 'Drill reps', value: st.reps })}</div>
 <div class="card" style="margin-top:12px">${weekDots(ws)}<p class="small muted" style="margin-top:10px">Filled is done, dashed is planned. Rest days never break anything.</p><p style="margin-top:8px">${tag({ label: `${st.pitches} ${st.pitches === 1 ? 'pitch' : 'pitches'} this week` })}</p></div>
 <div class="sec"><h2>Current goals</h2><button class="link" data-act="goto" data-v="progress" data-seg="goals">All goals</button></div>
 ${goals.length ? goals.slice(0, 4).map(goalCard).join('') : `<div class="empty"><b>No goals yet</b>Pick one or two things to focus on.<div style="margin-top:10px"><button class="btn" data-act="gnew">Add a goal</button></div></div>`}
 <div class="sec"><h2>Recently saved videos</h2><button class="link" data-act="goto" data-v="videos">Library</button></div>
 ${vids.length ? vids.map(vCard).join('') : `<div class="empty"><b>No training videos yet</b>Paste a link from a coach or YouTube.<div style="margin-top:10px"><button class="btn" data-act="vnew">Add a video</button></div></div>`}`;
  },
};
