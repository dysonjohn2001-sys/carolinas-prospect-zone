/* Player view. */
import {isDone} from '../core/constants.js';
import {addDays,fmtD,todayStr,wkStart} from '../core/dates.js';
import {esc,safeHref} from '../core/dom.js';
import {S,byDate,list,settings} from '../core/state.js';
import {planStreak,rangeStats} from '../core/stats.js';
import {catLine,weekDots} from './cards.js';
import {VIEWS} from './render.js';

VIEWS.player={body(){
 const t=todayStr(),ws=wkStart(t),st=rangeStats(ws,addDays(ws,6)),tgt=settings().weeklyTarget||3;
 const today=list('workouts').filter(w=>w.date===t).sort(byDate);
 const next=today.find(w=>w.status==='planned');
 const total=list('workouts').filter(isDone).length,streak=planStreak(),refl=list('workouts').filter(w=>w.reflection).length;
 const drillsTried=new Set(list('workouts').filter(isDone).flatMap(w=>(w.items||[]).map(i=>i.drillId||i.name))).size;
 const ms=[[1,'First workout',total],[5,'5 workouts',total],[10,'10 workouts',total],[25,'25 workouts',total],[50,'50 workouts',total],[2,'2 weeks on plan',streak],[4,'4 weeks on plan',streak],[5,'5 reflections',refl],[10,'10 drills tried',drillsTried]];
 const seam='<svg class="seam" width="220" height="220" viewBox="0 0 220 220" aria-hidden="true"><circle cx="110" cy="110" r="100" fill="none" stroke="#fff" stroke-width="6"/><path d="M50 30c40 50 40 110 0 160M170 30c-40 50-40 110 0 160" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="10 8"/></svg>';
 return `<section class="card hero">${seam}<div class="k">Hey there! · ${esc(fmtD(t,{weekday:'long'}))}</div>
 ${next?`<h2>${esc(next.title||catLine(next)||"Today's workout")}</h2><p>${(next.items||[]).length} drill${(next.items||[]).length===1?'':'s'}${next.duration?' · about '+esc(next.duration)+' min':''}</p><button class="btn p big" data-act="start" data-id="${esc(next.id)}">Let's go</button>`
 :today.some(isDone)?`<h2>You put in the work today</h2><p>Nice job. Rest up and have fun.</p>`
 :`<h2>No workout today</h2><p>Rest days help you get stronger. Enjoy it!</p>`}</section>
 ${next&&(next.items||[]).length?`<div class="sec"><h2>Today's drills</h2></div>${next.items.map(i=>{const d=S.drills.get(i.drillId);const vids=(d&&d.videoIds||[]).filter(id=>S.videos.has(id));return `<div class="card"><div class="tt">${esc(i.name)}</div><div class="meta">${i.sets?esc(i.sets)+' sets × ':''}${esc(i.reps||'')}${i.reps?' reps':''}</div>${d&&d.kid?`<p style="margin:8px 0 0">${esc(d.kid)}</p>`:''}${d&&d.cues?`<p class="small" style="margin:6px 0 0"><b>Think:</b> ${esc(d.cues)}</p>`:''}${vids.map(id=>{const v=S.videos.get(id);const h=safeHref(v.url);return h?`<a class="btn sm" style="margin-top:8px" href="${h}" target="_blank" rel="noopener">Watch: ${esc(v.title||'demo')}</a>`:''}).join(' ')}</div>`}).join('')}`:''}
 <div class="sec"><h2>This week</h2><span class="small muted">${st.sessions} of ${tgt} done</span></div>
 <div class="card">${weekDots(ws)}<div class="small muted" style="margin-top:8px">Rest days don't break anything. Every session counts.</div></div>
 <div class="sec"><h2>Milestones</h2></div>
 <div class="badges">${ms.map(([n,l,v])=>`<div class="badge ${v>=n?'':'lock'}"><b>${Math.min(v,n)}/${n}</b>${esc(l)}</div>`).join('')}</div>
 <div class="sec"><h2>Done recently</h2></div>
 ${list('workouts').filter(isDone).sort((a,b)=>byDate(b,a)).slice(0,5).map(w=>`<div class="card"><div class="tt">${esc(w.title||catLine(w)||'Workout')}</div><div class="meta">${esc(fmtD(w.date))}${w.duration?' · '+esc(w.duration)+' min':''}</div>${w.reflection?`<p style="margin:6px 0 0">“${esc(w.reflection)}”</p>`:''}</div>`).join('')||'<div class="empty">Your finished workouts will show up here.</div>'}
 <div style="margin-top:16px"><button class="btn big" data-act="quick">I practiced — log it</button></div>`;
}};
