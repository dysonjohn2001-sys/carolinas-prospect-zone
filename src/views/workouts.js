/* Workouts tab, workout detail, editor and quick log. */
import {ICONS} from '../ui/parts.js';
import {CATS,EQUIP,STAT,isDone} from '../core/constants.js';
import {addDays,fmtD,nowISO,todayStr,wkStart} from '../core/dates.js';
import {$,$$,esc} from '../core/dom.js';
import {chips,getChip,getChips,kv,linkField,ratings,readLinks,readRatings,val,vidTitle} from '../core/forms.js';
import {closeSheet,openSheet} from '../core/sheets.js';
import {S,byDate,list} from '../core/state.js';
import {repsOf} from '../core/stats.js';
import {toast} from '../core/toast.js';
import {num,uid} from '../core/util.js';
import {pend} from '../store/pending.js';
import {save} from '../store/writes.js';
import {catLine,wCard} from './cards.js';
import {VIEWS} from './render.js';

VIEWS.workouts={shell(){return `<div class="grid2" style="margin-bottom:12px"><button class="btn p big" data-act="wnew">+ Plan</button><button class="btn big" data-act="quick">Log a workout</button></div>
 <div class="seg">${[['week','Calendar'],['history','History']].map(([v,l])=>`<button data-act="wseg" data-v="${v}" aria-pressed="${S.wseg===v}">${l}</button>`).join('')}</div>
 ${S.wseg==='history'?`<div class="search"><input type="search" id="hq" placeholder="Search notes, drills, titles" value="${esc(S.hq)}" aria-label="Search history"></div>`:''}`},
 body(){
 if(S.wseg==='history'){
  const q=S.hq.toLowerCase();
  const h=list('workouts').filter(w=>w.status!=='planned'||w.date<todayStr()).filter(w=>!q||JSON.stringify([w.title,w.notes,w.cues,w.reflection,catLine(w),(w.items||[]).map(i=>i.name)]).toLowerCase().includes(q)).sort((a,b)=>byDate(b,a));
  return h.length?h.map(wCard).join(''):`<div class="empty"><b>${q?'No matches':'No history yet'}</b>${q?'Try another word.':'Completed, modified and skipped sessions show up here.'}</div>`;
 }
 const ws=S.wk||wkStart(todayStr()),t=todayStr();
 return `<div class="wk"><button class="navbtn" data-act="wk" data-v="-7" aria-label="Previous week">${ICONS.back}</button><b>${esc(fmtD(ws,{month:'short',day:'numeric'}))} – ${esc(fmtD(addDays(ws,6),{month:'short',day:'numeric'}))}</b><button class="navbtn" data-act="wk" data-v="7" aria-label="Next week">${ICONS.next}</button></div>
 ${ws!==wkStart(t)?'<div style="text-align:center;margin-bottom:10px"><button class="link" data-act="wk" data-v="0">Back to this week</button></div>':''}
 ${[0,1,2,3,4,5,6].map(i=>{const d=addDays(ws,i);const day=list('workouts').filter(w=>w.date===d).sort(byDate);return `<div class="dayblock ${d===t?'today':''}"><h3>${esc(fmtD(d))}${d===t?' · Today':''}</h3>${day.length?day.map(wCard).join(''):`<button class="link" data-act="wnew" data-date="${d}">+ Plan for this day</button>`}</div>`}).join('')}`;
}};
export function workoutDetail(id){
 let seen=false;
 const sh=openSheet('Workout','',{refresh:s=>fill(s)});
 function fill(s){const w=S.workouts.get(id);if(!w){if(seen)closeSheet(s);else s.body.innerHTML='<div class="empty">Loading…</div>';return}seen=true;
  s.body.innerHTML=`<div class="row"><span class="pill ${esc(w.status)}">${esc(Object.fromEntries(STAT)[w.status])}</span>${pend[w.id]?'<span class="pill pend">Pending save</span>':''}</div>
  <h3 style="font-size:28px;margin:8px 0 2px">${esc(w.title||catLine(w)||'Workout')}</h3><div class="muted">${esc(fmtD(w.date,{weekday:'long',month:'long',day:'numeric'}))}${w.duration?' · '+esc(w.duration)+' min':''}</div>
  ${w.status==='planned'?`<div style="margin:14px 0"><button class="btn p big" data-act="start" data-id="${esc(id)}">Start workout</button></div><div class="grid2"><button class="btn w" data-act="wmark" data-v="completed" data-id="${esc(id)}">Mark completed</button><button class="btn w" data-act="wmark" data-v="skipped" data-id="${esc(id)}">Skip</button></div>`:''}
  ${kv('Categories',catLine(w))}
  ${(w.items||[]).length?`<div class="kv"><b>Drills</b>${w.items.map(i=>`<div>${i.done?'Done: ':''}${esc(i.name)}${i.sets||i.reps?' — '+esc([i.sets&&i.sets+' sets',i.reps&&i.reps+' reps'].filter(Boolean).join(' × ')):''}</div>`).join('')}<div class="small muted">Total drill reps: ${repsOf(w)}</div></div>`:''}
  ${kv('Pitch count',w.pitchCount)}${kv('Other throws',w.throwCount)}${kv('Equipment',(w.equip||[]).join(', '))}${kv('Coaching cues',w.cues)}${kv('Notes',w.notes)}${kv('What went well',w.reflection)}
  ${w.effort||w.confidence||w.enjoyment?kv('Ratings',[w.effort&&'Effort '+w.effort,w.confidence&&'Confidence '+w.confidence,w.enjoyment&&'Fun '+w.enjoyment].filter(Boolean).join(' · ')):''}
  ${(w.videoIds||[]).length?`<div class="kv"><b>Linked videos</b>${w.videoIds.filter(v=>S.videos.has(v)).map(v=>`<button class="link" data-act="vopen" data-id="${esc(v)}">${esc(vidTitle(v))}</button>`).join('<br>')}</div>`:''}
  <div class="grid2" style="margin-top:16px"><button class="btn w" data-act="wedit" data-id="${esc(id)}">Edit</button><button class="btn w" data-act="wcopy" data-id="${esc(id)}">Copy</button></div>
  <button class="btn danger w" style="margin-top:10px" data-act="wdel" data-id="${esc(id)}">Delete workout</button>`}
 fill(sh);
}
export const itemRow=i=>`<div class="item" data-drill="${esc(i.drillId||'')}" data-iid="${esc(i.id||uid())}" data-done="${i.done?1:''}"><input name="iname" value="${esc(i.name||'')}" placeholder="Drill name" aria-label="Drill name"><input name="isets" type="number" inputmode="numeric" value="${esc(i.sets??'')}" placeholder="Sets" aria-label="Sets"><span class="muted">×</span><input name="ireps" type="number" inputmode="numeric" value="${esc(i.reps??'')}" placeholder="Reps" aria-label="Reps"><button type="button" class="xs" data-act="delrow" aria-label="Remove drill">×</button></div>`;
const readItems=f=>$$('.item',f).map(r=>({id:r.dataset.iid,drillId:r.dataset.drill||null,name:$('[name=iname]',r).value.trim(),sets:num($('[name=isets]',r).value),reps:num($('[name=ireps]',r).value),done:!!r.dataset.done})).filter(i=>i.name);
export function workoutEditor(src,o={}){
 const w=src?JSON.parse(JSON.stringify(src)):{date:o.date||todayStr(),status:'planned',cats:[],items:[],equip:[],videoIds:[]};
 const isNew=!src||o.copy;
 if(o.copy){w.date=todayStr();w.status='planned';['effort','confidence','enjoyment','reflection','completedAt'].forEach(k=>delete w[k]);w.items=(w.items||[]).map(i=>({...i,id:uid(),done:false}))}
 if(o.addDrill){w.items.push(o.addDrill)}
 const otherEq=(w.equip||[]).filter(e=>!EQUIP.includes(e)).join(', ');
 const sh=openSheet(isNew?(o.copy?'Copy workout':'Plan a workout'):'Edit workout',`<form class="f" novalidate>
 <div class="grid2"><label>Date<input type="date" name="date" value="${esc(w.date)}" required></label><label>Minutes<input type="number" inputmode="numeric" name="duration" value="${esc(w.duration??'')}" placeholder="45"></label></div>
 <label>Title <span class="hint">optional</span><input name="title" value="${esc(w.title||'')}" placeholder="e.g. Cage: timing + front leg"></label>
 <div class="fl">Categories</div>${chips('cats',CATS,w.cats,true)}
 <div class="fl">Status</div>${chips('status',STAT,[w.status])}
 <div class="fl">Drills <span class="hint">sets × reps — edit freely</span></div><div class="items">${(w.items||[]).map(itemRow).join('')}</div>
 <div class="row"><button type="button" class="btn sm" data-act="additem">+ From drill library</button><button type="button" class="btn sm" data-act="addcustom">+ Custom drill</button></div>
 <div class="grid2"><label>Pitch count <span class="hint">pitching only</span><input type="number" inputmode="numeric" name="pitchCount" value="${esc(w.pitchCount??'')}"></label><label>Other throws <span class="hint">not pitches</span><input type="number" inputmode="numeric" name="throwCount" value="${esc(w.throwCount??'')}"></label></div>
 <div class="fl">Equipment</div>${chips('equip',EQUIP.map(e=>[e,e]),w.equip,true)}
 <label>Other equipment<input name="equipOther" value="${esc(otherEq)}" placeholder="comma separated"></label>
 <label>Coaching cues<textarea name="cues" placeholder="e.g. Quiet head. Land soft.">${esc(w.cues||'')}</textarea></label>
 <label>Notes<textarea name="notes">${esc(w.notes||'')}</textarea></label>
 ${ratings(w)}
 <label>What went well today?<textarea name="reflection">${esc(w.reflection||'')}</textarea></label>
 <div class="fl">Linked training videos</div>${linkField(w.videoIds)}
 ${isNew?`<label>Repeat weekly <span class="hint">same day, extra weeks</span><select name="repeat">${[0,1,2,3,4,5,6,7,8,10,12].map(n=>`<option value="${n}">${n?n+' more week'+(n>1?'s':''):'Don\'t repeat'}</option>`).join('')}</select></label>`:''}
 <div class="savebar"><button class="btn p big" type="submit">Save workout</button></div></form>`,{sticky:true});
 const f=$('form',sh.body);
 f.addEventListener('submit',async e=>{e.preventDefault();
  const date=val(f,'date');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){toast('Pick a date first.','warn');return}
  const eq=[...getChips(f,'equip'),...val(f,'equipOther').split(',').map(s=>s.trim()).filter(Boolean)];
  const id=isNew?uid():w.id;
  const doc={...(isNew?{}:w),date,title:val(f,'title'),duration:num(val(f,'duration')),cats:getChips(f,'cats'),status:getChip(f,'status')||'planned',items:readItems(f),pitchCount:num(val(f,'pitchCount')),throwCount:num(val(f,'throwCount')),equip:eq,cues:val(f,'cues'),notes:val(f,'notes'),reflection:val(f,'reflection'),...readRatings(f),videoIds:readLinks(f),updatedAt:nowISO()};
  delete doc.id;if(isNew)doc.createdAt=nowISO();
  if(isDone(doc)&&!doc.completedAt)doc.completedAt=nowISO();
  const rep=isNew?+val(f,'repeat')||0:0;if(rep){doc.seriesId=uid()}
  const btn=$('[type=submit]',f);btn.disabled=true;btn.textContent='Saving…';
  const r=await save('workouts',id,doc,'Workout saved');
  if(r&&rep){for(let k=1;k<=rep;k++){const c={...doc,date:addDays(date,7*k),status:'planned',createdAt:nowISO(),updatedAt:nowISO()};['effort','confidence','enjoyment','reflection','completedAt'].forEach(x=>delete c[x]);c.items=c.items.map(i=>({...i,id:uid(),done:false}));const rr=await save('workouts',uid(),c,`Repeat ${k} of ${rep} saved`);if(!rr)break}}
  if(r){closeSheet(sh);if(o.after)o.after(id)}else{btn.disabled=false;btn.textContent='Save workout'}
 });
 return sh;
}
export function quickLog(){
 const t=todayStr();
 const sh=openSheet(S.mode==='player'?'Log your practice':'Log a workout',`<form class="f" novalidate>
 <div class="fl">When</div>${chips('when',[[t,'Today'],[addDays(t,-1),'Yesterday'],['other','Other day']],[t])}
 <input type="date" name="date" value="${t}" style="margin-top:8px;display:none" aria-label="Date">
 <div class="fl">What did you work on?</div>${chips('cats',CATS,[],true)}
 <div class="fl">How long? <span class="hint">minutes</span></div>${chips('dur',[15,20,30,45,60,90].map(n=>[n,n]),[])}
 ${ratings({})}
 <label>${S.mode==='player'?'What went well today?':'Quick note'} <span class="hint">optional</span><textarea name="notes" style="min-height:60px"></textarea></label>
 <div class="savebar"><button class="btn p big" type="submit">Save</button></div></form>`,{sticky:true});
 const f=$('form',sh.body);
 f.addEventListener('click',e=>{const b=e.target.closest('[data-chips=when] .chip');if(b)$('[name=date]',f).style.display=b.dataset.v==='other'?'block':'none'});
 f.addEventListener('submit',async e=>{e.preventDefault();
  const wv=getChip(f,'when');const date=wv==='other'||!wv?val(f,'date'):wv;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){toast('Pick a date.','warn');return}
  const n=val(f,'notes');
  const doc={date,title:'',cats:getChips(f,'cats'),status:'completed',duration:num(getChip(f,'dur')),items:[],equip:[],...readRatings(f),notes:S.mode==='player'?'':n,reflection:S.mode==='player'?n:'',quick:true,createdAt:nowISO(),updatedAt:nowISO(),completedAt:nowISO(),videoIds:[]};
  const btn=$('[type=submit]',f);btn.disabled=true;btn.textContent='Saving…';
  const r=await save('workouts',uid(),doc,S.mode==='player'?'Logged — nice work!':'Workout logged');
  if(r)closeSheet(sh);else{btn.disabled=false;btn.textContent='Save'}
 });
}
