/* Drills tab, drill detail and editor. */
import {CATN,CATS,EQUIP,FOCUS} from '../core/constants.js';
import {fmtD,nowISO,todayStr} from '../core/dates.js';
import {$,esc,safeHref} from '../core/dom.js';
import {chips,getChip,getChips,kv,linkField,readLinks,val,vidTitle} from '../core/forms.js';
import {ask,closeSheet,openSheet} from '../core/sheets.js';
import {S,byDate,list} from '../core/state.js';
import {toast} from '../core/toast.js';
import {num,uid} from '../core/util.js';
import {save} from '../store/writes.js';
import {catLine,dCard} from './cards.js';
import {VIEWS} from './render.js';
import {workoutEditor} from './workouts.js';

VIEWS.drills={shell(){return `<button class="btn p big" data-act="dnew" style="margin-bottom:12px">+ New drill</button>
 <div class="search"><input type="search" id="dq" placeholder="Search drills, cues, equipment" value="${esc(S.dq)}" aria-label="Search drills"></div>
 <div class="seg">${[['all','All'],...CATS,...FOCUS.map(f=>['f:'+f,f])].map(([v,l])=>`<button data-act="dcat" data-v="${esc(v)}" aria-pressed="${S.dcat===v}">${esc(l)}</button>`).join('')}</div>`},
 body(){
 const q=S.dq.toLowerCase();
 const ds=list('drills').filter(d=>S.dcat==='all'||(S.dcat.startsWith('f:')?(d.focus||[]).includes(S.dcat.slice(2)):d.category===S.dcat)).filter(d=>!q||JSON.stringify([d.name,d.goal,d.instructions,d.kid,d.cues,d.mistakes,d.notes,d.equip,d.focus,CATN[d.category]]).toLowerCase().includes(q)).sort((a,b)=>a.name.localeCompare(b.name));
 const note=S.dcat.startsWith('f:')?'<p class="small muted">Hitting focus areas are your own training priorities, not a diagnosis of your player\'s swing.</p>':'';
 return note+(ds.length?ds.map(dCard).join(''):`<div class="empty"><b>${q||S.dcat!=='all'?'No drills match':'Your drill library is empty'}</b>${q||S.dcat!=='all'?'Try a different search or filter.':'Add the drills you use at the cage.'}</div>`);
}};
export function drillDetail(id){
 const sh=openSheet('Drill','',{refresh:s=>fill(s)});
 function fill(s){const d=S.drills.get(id);if(!d){closeSheet(s);return}
  const vids=(d.videoIds||[]).filter(v=>S.videos.has(v));
  s.body.innerHTML=`${d.example?'<span class="pill ex">Example — edit or delete freely</span>':''}<h3 style="font-size:30px;margin:8px 0 2px">${esc(d.name)}</h3><div class="muted">${esc([CATN[d.category],...(d.focus||[])].filter(Boolean).join(' · '))}</div>
  <button class="btn p big" style="margin:14px 0" data-act="d2w" data-id="${esc(id)}">Add to a workout</button>
  ${kv('Skill or goal',d.goal)}${kv('How to do it',d.instructions)}${kv('Say it to your player',d.kid)}${kv('Equipment',(d.equip||[]).join(', '))}${kv('Suggested dose',d.dose)}${kv('Coaching cues',d.cues)}${kv('Common mistakes to watch for',d.mistakes)}${kv('How it worked for your player',d.notes)}
  <div class="kv"><b>Linked videos</b>${vids.length?vids.map(v=>{const x=S.videos.get(v);const h=safeHref(x.url);return `<div class="row" style="margin:4px 0"><button class="link" data-act="vopen" data-id="${esc(v)}">${esc(vidTitle(v))}</button>${h?` <a class="small" href="${h}" target="_blank" rel="noopener">open ↗</a>`:''}</div>`}).join(''):'<div class="muted">None yet</div>'}<button class="btn sm" data-act="dlink" data-id="${esc(id)}" style="margin-top:6px">+ Link a video</button></div>
  <div class="grid2" style="margin-top:16px"><button class="btn w" data-act="dedit" data-id="${esc(id)}">Edit</button><button class="btn danger w" data-act="ddel" data-id="${esc(id)}">Delete</button></div>`}
 fill(sh);
}
export function drillEditor(src){
 const d=src?JSON.parse(JSON.stringify(src)):{category:'hitting',focus:[],equip:[],videoIds:[]};const isNew=!src;
 const sh=openSheet(isNew?'New drill':'Edit drill',`<form class="f" novalidate>
 <label>Drill name<input name="name" value="${esc(d.name||'')}" required></label>
 <div class="fl">Category</div>${chips('category',CATS,[d.category])}
 <div class="fl">Hitting focus <span class="hint">your training priorities, not a diagnosis</span></div>${chips('focus',FOCUS.map(x=>[x,x]),d.focus,true)}
 <label>Skill or development goal<input name="goal" value="${esc(d.goal||'')}"></label>
 <label>Simple instructions<textarea name="instructions">${esc(d.instructions||'')}</textarea></label>
 <label>How to explain it to your player<textarea name="kid">${esc(d.kid||'')}</textarea></label>
 <div class="fl">Equipment</div>${chips('equip',EQUIP.map(e=>[e,e]),d.equip,true)}
 <label>Suggested dose <span class="hint">e.g. 3 sets × 8 swings</span><input name="dose" value="${esc(d.dose||'')}"></label>
 <div class="grid2"><label>Default sets<input type="number" inputmode="numeric" name="sets" value="${esc(d.sets??'')}"></label><label>Default reps<input type="number" inputmode="numeric" name="reps" value="${esc(d.reps??'')}"></label></div>
 <label>Coaching cues <span class="hint">one or two</span><textarea name="cues">${esc(d.cues||'')}</textarea></label>
 <label>Common mistakes to watch for<textarea name="mistakes">${esc(d.mistakes||'')}</textarea></label>
 <label>My notes on how it worked for your player<textarea name="notes">${esc(d.notes||'')}</textarea></label>
 <div class="fl">Linked training videos</div>${linkField(d.videoIds)}
 ${d.example?`<div class="fl">Example label</div>${chips('ex',[['keep','Keep "Example"'],['drop','Remove label']],['keep'])}`:''}
 <div class="savebar"><button class="btn p big" type="submit">Save drill</button></div></form>`,{sticky:true});
 const f=$('form',sh.body);
 f.addEventListener('submit',async e=>{e.preventDefault();
  const name=val(f,'name');if(!name){toast('Give the drill a name.','warn');return}
  const doc={...d,name,category:getChip(f,'category')||'hitting',focus:getChips(f,'focus'),goal:val(f,'goal'),instructions:val(f,'instructions'),kid:val(f,'kid'),equip:getChips(f,'equip'),dose:val(f,'dose'),sets:num(val(f,'sets')),reps:num(val(f,'reps')),cues:val(f,'cues'),mistakes:val(f,'mistakes'),notes:val(f,'notes'),videoIds:readLinks(f),updatedAt:nowISO()};
  if(d.example&&getChip(f,'ex')==='drop')doc.example=false;
  delete doc.id;if(isNew)doc.createdAt=nowISO();
  const id=isNew?uid():d.id;const btn=$('[type=submit]',f);btn.disabled=true;
  const r=await save('drills',id,doc,'Drill saved');if(r)closeSheet(sh);else btn.disabled=false;
 });
}
export async function drillToWorkout(did){
 const d=S.drills.get(did);if(!d)return;
 const t=todayStr();const up=list('workouts').filter(w=>w.status==='planned'&&w.date>=t).sort(byDate).slice(0,12);
 const item={id:uid(),drillId:did,name:d.name,sets:d.sets??null,reps:d.reps??null,done:false};
 const sh=openSheet('Add “'+d.name+'” to…',`<button class="btn p big" data-new="1">New workout</button><div class="sec"><h2>Planned workouts</h2></div>${up.length?up.map(w=>`<button class="card" data-w="${esc(w.id)}"><div class="tt">${esc(w.title||catLine(w)||'Workout')}</div><div class="meta">${esc(fmtD(w.date))} · ${(w.items||[]).length} drills</div></button>`).join(''):'<div class="empty">No upcoming planned workouts.</div>'}`);
 sh.body.addEventListener('click',async e=>{const n=e.target.closest('[data-new]'),b=e.target.closest('[data-w]');
  if(n){closeSheet(sh);workoutEditor(null,{addDrill:item})}
  if(b){const w=S.workouts.get(b.dataset.w);if(!w)return;if((w.items||[]).some(i=>i.drillId===did)&&!(await ask('This drill is already in that workout. Add it again?','Add again',false)))return;
   const doc={...w,items:[...(w.items||[]),item],cats:[...new Set([...(w.cats||[]),d.category])],updatedAt:nowISO()};delete doc.id;
   const r=await save('workouts',w.id,doc,'Added to '+(w.title||fmtD(w.date)));if(r)closeSheet(sh)}
 });
}
