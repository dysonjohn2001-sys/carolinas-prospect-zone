/* List cards shared by several screens. */
import {CATN,STAT,VSTN,isDone} from '../core/constants.js';
import {addDays,fmtD,todayStr,wkStart} from '../core/dates.js';
import {esc} from '../core/dom.js';
import {thumb} from '../core/links.js';
import {S,list} from '../core/state.js';
import {rangeStats} from '../core/stats.js';
import {pend} from '../store/pending.js';

export const wCard=w=>{const n=(w.items||[]).length;return `<button class="card" data-act="wopen" data-id="${esc(w.id)}"><div class="row" style="justify-content:space-between"><span class="tt">${esc(w.title||catLine(w)||'Workout')}</span><span class="pill ${esc(w.status)}">${esc(Object.fromEntries(STAT)[w.status]||w.status)}</span>${pend[w.id]?'<span class="pill pend">Pending</span>':''}</div><div class="meta">${esc(fmtD(w.date))}${w.duration?' · '+esc(w.duration)+' min':''}${n?' · '+n+' drill'+(n>1?'s':''):''}${w.pitchCount?' · '+esc(w.pitchCount)+' pitches':''}</div>${w.title?`<div class="meta">${esc(catLine(w))}</div>`:''}</button>`};
export const catLine=w=>(w.cats||[]).map(c=>CATN[c]||c).join(' · ');
export const vCard=v=>`<button class="card vrow" data-act="vopen" data-id="${esc(v.id)}">${thumb(v)}<div style="flex:1"><div class="tt">${esc(v.title||v.url)}</div><div class="meta">${esc([v.creator,CATN[v.category]].filter(Boolean).join(' · '))}</div><div><span class="pill">${esc(VSTN[v.status]||'To Watch')}</span>${v.unavailable?'<span class="pill skipped">Link unavailable</span>':''}${pend[v.id]?'<span class="pill pend">Pending</span>':''}</div></div></button>`;
export const dCard=d=>`<button class="card" data-act="dopen" data-id="${esc(d.id)}"><div class="row" style="justify-content:space-between"><span class="tt">${esc(d.name)}</span>${d.example?'<span class="pill ex">Example</span>':''}</div><div class="meta">${esc([CATN[d.category],...(d.focus||[])].filter(Boolean).join(' · '))}</div>${d.dose?`<div class="meta">${esc(d.dose)}</div>`:''}</button>`;
export const weekDots=(ws)=>{const t=todayStr();return `<div class="week">${[0,1,2,3,4,5,6].map(i=>{const d=addDays(ws,i);const day=list('workouts').filter(w=>w.date===d);const done=day.some(isDone),plan=day.some(w=>w.status==='planned');return `<div class="day">${fmtD(d,{weekday:'narrow'})}<div class="dot ${done?'on':plan?'plan':''} ${d===t?'today':''}">${done?'✓':new Date(d+'T12:00:00Z').getUTCDate()}</div></div>`}).join('')}</div>`};
export const goalCard=g=>{const p=goalProgress(g);return `<button class="card" data-act="gopen" data-id="${esc(g.id)}"><div class="row" style="justify-content:space-between"><span class="tt">${esc(g.title)}</span><span class="pill">${g.type==='skill'?'Skill':'Consistency'}</span>${g.active===false?'<span class="pill skipped">Paused</span>':''}</div><div class="meta">${esc(p.line)}</div>${p.pct!=null?`<div class="prog" style="margin:8px 0 0"><i style="width:${p.pct}%;animation:none;margin:0"></i></div>`:''}${g.target?`<div class="meta">Target date ${esc(fmtD(g.target,{month:'short',day:'numeric',year:'numeric'}))}</div>`:''}</button>`};
export function goalProgress(g){
 const ws=wkStart(todayStr());
 if(g.type==='sessions'){const n=rangeStats(ws,addDays(ws,6)).sessions,t=+g.perWeek||3;return {line:`This week: ${n} of ${t} sessions`,pct:Math.min(100,n/t*100)}}
 if(g.type==='drill'){const d=S.drills.get(g.drillId);const n=rangeStats(ws,addDays(ws,6)).done.filter(w=>(w.items||[]).some(i=>i.drillId===g.drillId)).length,t=+g.perWeek||2;return {line:`${d?d.name:'Drill'} this week: ${n} of ${t}`,pct:Math.min(100,n/t*100)}}
 const obs=(g.obs||[]).slice().sort((a,b)=>a.date.localeCompare(b.date));const m=obs.filter(o=>o.kind==='measured');
 return {line:obs.length?`${obs.length} dated note${obs.length>1?'s':''}${m.length?` · ${m.length} measured (latest ${m[m.length-1].value}${m[m.length-1].unit?' '+m[m.length-1].unit:''})`:''}`:'No observations yet',pct:null};
}
