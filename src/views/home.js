/* Home tab. */
import {isDone} from '../core/constants.js';
import {addDays,fmtD,todayStr,wkStart} from '../core/dates.js';
import {esc} from '../core/dom.js';
import {byDate,list,settings} from '../core/state.js';
import {rangeStats} from '../core/stats.js';
import {catLine,goalCard,vCard,weekDots} from './cards.js';
import {VIEWS} from './render.js';

VIEWS.home={body(){
 const t=todayStr(),ws=wkStart(t),st=rangeStats(ws,addDays(ws,6)),tgt=settings().weeklyTarget||3;
 const today=list('workouts').filter(w=>w.date===t).sort(byDate);
 const next=today.find(w=>w.status==='planned');
 const goals=list('goals').filter(g=>g.active!==false);
 const vids=list('videos').sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'')).slice(0,4);
 const seam='<svg class="seam" width="220" height="220" viewBox="0 0 220 220" aria-hidden="true"><circle cx="110" cy="110" r="100" fill="none" stroke="#fff" stroke-width="6"/><path d="M50 30c40 50 40 110 0 160M170 30c-40 50-40 110 0 160" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="10 8"/></svg>';
 return `<section class="card hero">${seam}<div class="k">Today · ${esc(fmtD(t,{weekday:'long',month:'short',day:'numeric'}))}</div>
 ${next?`<h2>${esc(next.title||catLine(next)||'Workout')}</h2><p>${esc([catLine(next),next.duration?next.duration+' min':'',(next.items||[]).length?(next.items.length+' drill'+(next.items.length>1?'s':'')):''].filter(Boolean).join(' · '))}</p><button class="btn p big" data-act="start" data-id="${esc(next.id)}">Start workout</button><div class="row" style="margin-top:10px"><button class="btn sm ghost" style="color:#fff;border-color:#ffffff55" data-act="wopen" data-id="${esc(next.id)}">View plan</button></div>`
 :today.some(isDone)?`<h2>Nice work today</h2><p>${today.filter(isDone).length} session logged. Rest and recovery count too.</p><button class="btn p big" data-act="quick">Log another</button>`
 :`<h2>Nothing planned today</h2><p>Plan a session, log one you already did, or enjoy a rest day.</p><button class="btn p big" data-act="wnew">Plan today's workout</button>`}
 </section>
 <div class="grid2"><button class="btn big" data-act="quick">Log a workout</button><button class="btn big" data-act="wnew">Plan workout</button></div>
 <button class="btn big w" style="margin-top:10px" data-act="vcoach">Video coach: analyze a clip</button>
 <div class="sec"><h2>This week</h2><span class="muted small">${esc(fmtD(ws,{month:'short',day:'numeric'}))} – ${esc(fmtD(addDays(ws,6),{month:'short',day:'numeric'}))}</span></div>
 <div class="stats"><div class="stat"><b>${st.sessions}<span style="font-size:18px">/${tgt}</span></b><span>workouts done</span></div><div class="stat"><b>${st.min}</b><span>minutes</span></div><div class="stat"><b>${st.reps}</b><span>drill reps</span></div><div class="stat"><b>${st.pitches}</b><span>pitches</span></div></div>
 <div class="card" style="margin-top:10px">${weekDots(ws)}<div class="small muted" style="margin-top:8px">Filled = done · dashed = planned. Rest days never break anything.</div></div>
 <div class="sec"><h2>Current goals</h2><button class="link" data-act="goto" data-v="progress" data-seg="goals">All goals</button></div>
 ${goals.length?goals.slice(0,4).map(goalCard).join(''):`<div class="empty"><b>No goals yet</b>Pick one or two things to focus on.<div style="margin-top:10px"><button class="btn" data-act="gnew">Add a goal</button></div></div>`}
 <div class="sec"><h2>Recently saved videos</h2><button class="link" data-act="goto" data-v="videos">Library</button></div>
 ${vids.length?vids.map(vCard).join(''):`<div class="empty"><b>No training videos yet</b>Paste a link from a coach or YouTube.<div style="margin-top:10px"><button class="btn" data-act="vnew">Add a video</button></div></div>`}`;
}};
