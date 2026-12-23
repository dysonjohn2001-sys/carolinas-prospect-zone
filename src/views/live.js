/* Live workout and finish screen. */
import {ICONS} from '../ui/parts.js';
import {nowISO} from '../core/dates.js';
import {$,esc,safeHref} from '../core/dom.js';
import {chips,getChip,ratings,readRatings,val} from '../core/forms.js';
import {fmtSecs} from '../core/links.js';
import {closeSheet,openSheet} from '../core/sheets.js';
import {S} from '../core/state.js';
import {ls,num} from '../core/util.js';
import {save} from '../store/writes.js';
import {catLine} from './cards.js';

export function startWorkout(id){
 const w=S.workouts.get(id);if(!w)return;
 let live=ls.get('cpz-live',null);if(!live||live.id!==id){live={id,start:Date.now(),done:{},sets:{}};ls.set('cpz-live',live)}
 const kid=S.mode==='player';
 let iv;
 const sh=openSheet(kid?"Let's go!":'Workout in progress',`<div class="live"><div class="row" style="justify-content:space-between;margin-bottom:12px"><div><div class="tt">${esc(w.title||catLine(w)||'Workout')}</div><div class="meta">Tap the circle when a drill is done</div></div><div class="timer" id="tm">0:00</div></div><div id="lis"></div>
 <div class="savebar"><button class="btn p big" data-act="finish">${kid?'I finished!':'Finish workout'}</button><button class="link" data-act="close" style="display:block;margin:8px auto 0">Pause — keep it planned</button></div></div>`,{full:true,sticky:true,onClose:()=>clearInterval(iv)});
 const tick=()=>{const e=$('#tm',sh.body);if(e)e.textContent=fmtSecs((Date.now()-live.start)/1000)};tick();iv=setInterval(tick,1000);
 const draw=()=>{const items=w.items||[];$('#lis',sh.body).innerHTML=items.length?items.map(i=>{const d=S.drills.get(i.drillId);const done=live.done[i.id];const sd=live.sets[i.id]||0;const vids=(d&&d.videoIds||[]).filter(x=>S.videos.has(x));
  return `<div class="li ${done?'done':''}"><button class="tick" data-act="ltick" data-i="${esc(i.id)}" aria-pressed="${!!done}" aria-label="Mark ${esc(i.name)} done">${done?ICONS.tick:''}</button><div style="flex:1"><div class="tt">${esc(i.name)}</div><div class="meta">${i.sets?esc(i.sets)+' sets':''}${i.sets&&i.reps?' × ':''}${i.reps?esc(i.reps)+' reps':''}</div>${d&&(kid?d.kid:d.cues)?`<p class="small" style="margin:6px 0 0">${esc(kid?d.kid:'Cue: '+d.cues)}</p>`:''}${i.sets?`<div class="row" style="margin-top:8px"><button class="btn sm" data-act="lset" data-i="${esc(i.id)}">+1 set</button><span class="small muted">${sd} of ${esc(i.sets)} sets</span></div>`:''}${vids.map(x=>{const v=S.videos.get(x);const h=safeHref(v.url);return h?`<a class="link" href="${h}" target="_blank" rel="noopener">Watch demo: ${esc(v.title||'video')}</a>`:''}).join('<br>')}</div></div>`}).join(''):'<div class="empty">No drills listed for this workout. Just tap Finish when you\'re done.</div>'};
 draw();
 sh.body.addEventListener('click',e=>{const t=e.target.closest('[data-act]');if(!t)return;
  if(t.dataset.act==='ltick'){e.stopPropagation();live.done[t.dataset.i]=!live.done[t.dataset.i];ls.set('cpz-live',live);draw()}
  if(t.dataset.act==='lset'){e.stopPropagation();const i=(w.items||[]).find(x=>x.id===t.dataset.i);live.sets[t.dataset.i]=Math.min((live.sets[t.dataset.i]||0)+1,+i.sets||99);if(live.sets[t.dataset.i]>=(+i.sets||99))live.done[t.dataset.i]=true;ls.set('cpz-live',live);draw()}
  if(t.dataset.act==='finish'){e.stopPropagation();finishWorkout(w,live,sh)}
 });
}
function finishWorkout(w,live,liveSh){
 const items=(w.items||[]);const all=items.every(i=>live.done[i.id]);
 const mins=Math.max(1,Math.round((Date.now()-live.start)/60000));
 const kid=S.mode==='player';const pitching=(w.cats||[]).includes('pitching');
 const sh=openSheet(kid?'Great job!':'Finish workout',`<form class="f" novalidate>
 ${kid?'':`<div class="fl">Status</div>${chips('status',[['completed','Completed'],['modified','Modified']],[all?'completed':'modified'])}`}
 <label>Minutes<input type="number" inputmode="numeric" name="duration" value="${mins}"></label>
 ${pitching||w.pitchCount?`<label>Pitch count<input type="number" inputmode="numeric" name="pitchCount" value="${esc(w.pitchCount??'')}"></label>`:''}
 ${ratings(w)}
 <label>What went well today?<textarea name="reflection">${esc(w.reflection||'')}</textarea></label>
 ${kid?'':`<label>Notes<textarea name="notes">${esc(w.notes||'')}</textarea></label>`}
 <div class="savebar"><button class="btn p big" type="submit">Save</button></div></form>`,{sticky:true});
 const f=$('form',sh.body);
 f.addEventListener('submit',async e=>{e.preventDefault();
  const doc={...w};delete doc.id;
  Object.assign(doc,{status:kid?(all?'completed':'modified'):(getChip(f,'status')||'completed'),duration:num(val(f,'duration')),reflection:val(f,'reflection'),...readRatings(f),items:items.map(i=>({...i,done:!!live.done[i.id],setsDone:live.sets[i.id]||null})),completedAt:nowISO(),updatedAt:nowISO()});
  if($('[name=pitchCount]',f))doc.pitchCount=num(val(f,'pitchCount'));
  if(!kid)doc.notes=val(f,'notes');
  const btn=$('[type=submit]',f);btn.disabled=true;btn.textContent='Saving…';
  const r=await save('workouts',w.id,doc,kid?'Saved — awesome work!':'Workout completed');
  if(r){ls.set('cpz-live',null);closeSheet(sh);closeSheet(liveSh)}else{btn.disabled=false;btn.textContent='Save'}
 });
}
