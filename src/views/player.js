/* Player mode: one clear thing to do next, in a player's words. No adult controls. */
import { isDone } from '../core/constants.js';
import { addDays, fmtD, todayStr, wkStart } from '../core/dates.js';
import { todayProgress } from '../core/diamond.js';
import { esc, safeHref } from '../core/dom.js';
import { S, byDate, list, settings } from '../core/state.js';
import { planStreak, rangeStats } from '../core/stats.js';
import { catLine, todayHero, todayRows, weekDots } from './cards.js';
import { VIEWS } from './render.js';

/* How to do one of today's drills: the kid-friendly words, the cue, and a video to watch. */
function drillHelp(item) {
  const d = S.drills.get(item.drillId);
  if (!d) return '';
  const watch = (d.videoIds || [])
    .filter((id) => S.videos.has(id))
    .map((id) => {
      const v = S.videos.get(id);
      const h = safeHref(v.url);
      return h ? `<a class="btn sm" style="margin-top:8px" href="${h}" target="_blank" rel="noopener">Watch: ${esc(v.title || 'demo')}</a>` : '';
    })
    .join('');
  if (!d.kid && !d.cues && !watch) return '';
  return `<div class="card"><div class="tt">${esc(item.name)}</div>${d.kid ? `<p style="margin-top:6px">${esc(d.kid)}</p>` : ''}${d.cues ? `<p class="small" style="margin-top:6px"><b>Think:</b> ${esc(d.cues)}</p>` : ''}${watch}</div>`;
}

VIEWS.player = {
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
    const finished = list('workouts').filter(isDone);
    const total = finished.length;
    const streak = planStreak();
    const refl = list('workouts').filter((w) => w.reflection).length;
    const drillsTried = new Set(finished.flatMap((w) => (w.items || []).map((i) => i.drillId || i.name))).size;
    const ms = [[1, 'First workout', total], [5, '5 workouts', total], [10, '10 workouts', total], [25, '25 workouts', total], [50, '50 workouts', total], [2, '2 weeks on plan', streak], [4, '4 weeks on plan', streak], [5, '5 reflections', refl], [10, '10 drills tried', drillsTried]];
    const help = progress.rows.map((r) => drillHelp(r.item)).join('');
    const card = next
      ? `<section class="card todaycard"><h2>${esc(next.title || catLine(next) || "Today's workout")}</h2>${next.duration ? `<p class="meta">About ${esc(next.duration)} min</p>` : ''}<button class="btn p big" style="margin-top:10px" data-act="start" data-id="${esc(next.id)}">Let's go</button></section>`
      : today.some(isDone)
        ? `<section class="card todaycard"><h2>You put in the work today</h2><p class="meta">Nice job. Rest up and have fun.</p></section>`
        : `<section class="card todaycard"><h2>No workout today</h2><p class="meta">Rest days help you get stronger. Enjoy it!</p></section>`;
    return `${todayHero(progress, { sessions: st.sessions, target: tgt, kid: true })}
 ${todayRows(progress, "Today's drills")}
 ${card}
 ${help ? `<div class="sec"><h2>How to do them</h2></div>${help}` : ''}
 <div class="sec"><h2>This week</h2><span class="small muted">${st.sessions} of ${tgt} done</span></div>
 <div class="card">${weekDots(ws)}<p class="small muted" style="margin-top:10px">Rest days don't break anything. Every session counts.</p></div>
 <div class="sec"><h2>Milestones</h2></div>
 <div class="badges">${ms.map(([n, l, v]) => `<div class="badge ${v >= n ? '' : 'lock'}"><b>${Math.min(v, n)}/${n}</b>${esc(l)}</div>`).join('')}</div>
 <div class="sec"><h2>Done recently</h2></div>
 ${
   finished
     .sort((a, b) => byDate(b, a))
     .slice(0, 5)
     .map((w) => `<div class="card"><div class="tt">${esc(w.title || catLine(w) || 'Workout')}</div><div class="meta">${esc(fmtD(w.date))}${w.duration ? ' · ' + esc(w.duration) + ' min' : ''}</div>${w.reflection ? `<p style="margin-top:6px">“${esc(w.reflection)}”</p>` : ''}</div>`)
     .join('') || '<div class="empty">Your finished workouts will show up here.</div>'
 }
 <div style="margin-top:16px"><button class="btn big" data-act="quick">I practiced. Log it</button></div>`;
  },
};
