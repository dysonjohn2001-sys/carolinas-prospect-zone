/* Goal editor, detail and dated observations. */
import {fmtD,nowISO,todayStr} from '../core/dates.js';
import {$,esc} from '../core/dom.js';
import {chips,getChip,kv,linkField,readLinks,val,vidTitle} from '../core/forms.js';
import {ask,closeSheet,openSheet} from '../core/sheets.js';
import {S,list} from '../core/state.js';
import {toast} from '../core/toast.js';
import {num,uid} from '../core/util.js';
import {save} from '../store/writes.js';
import {goalProgress} from './cards.js';

export function goalEditor(src){
 const g=src?JSON.parse(JSON.stringify(src)):{type:'sessions',perWeek:3,active:true,obs:[],videoIds:[]};const isNew=!src;
 const ds=list('drills').sort((a,b)=>a.name.localeCompare(b.name));
 const sh=openSheet(isNew?'New goal':'Edit goal',`<form class="f" novalidate>
 <label>Goal<input name="title" value="${esc(g.title||'')}" placeholder="e.g. 3 planned sessions a week"></label>
 <div class="fl">Type</div>${chips('type',[['sessions','Consistency: sessions per week'],['drill','Consistency: practice a drill'],['skill','Skill (dated observations)']],[g.type])}
 <div id="gx"></div>
 <label>What does success look like?<textarea name="def" placeholder="Be specific — what will you see or measure?">${esc(g.def||'')}</textarea></label>
 <label>Target date<input type="date" name="target" value="${esc(g.target||'')}"></label>
 <div class="fl">Status</div>${chips('active',[['1','Active'],['0','Paused']],[g.active===false?'0':'1'])}
 <div class="fl">Linked training videos</div>${linkField(g.videoIds)}
 <div class="savebar"><button class="btn p big" type="submit">Save goal</button></div></form>`,{sticky:true});
 const f=$('form',sh.body);
 const drawX=()=>{const t=getChip(f,'type');$('#gx',f).innerHTML=t==='sessions'?`<label>Sessions per week<input type="number" inputmode="numeric" name="perWeek" value="${esc(g.perWeek||3)}"></label>`:t==='drill'?`<label>Drill<select name="drillId">${ds.map(d=>`<option value="${esc(d.id)}"${d.id===g.drillId?' selected':''}>${esc(d.name)}</option>`).join('')||'<option value="">Add drills first</option>'}</select></label><label>Times per week<input type="number" inputmode="numeric" name="perWeek" value="${esc(g.perWeek||2)}"></label>`:'<p class="small muted">Add dated observations from the goal screen. Measured results and parent observations are labeled separately — no scores are invented.</p>'};
 drawX();$('[data-chips=type]',f).addEventListener('click',()=>setTimeout(drawX));
 f.addEventListener('submit',async e=>{e.preventDefault();const title=val(f,'title');if(!title){toast('Name the goal.','warn');return}
  const doc={...g,title,type:getChip(f,'type')||'sessions',perWeek:num(val(f,'perWeek')),drillId:val(f,'drillId')||null,def:val(f,'def'),target:val(f,'target'),active:getChip(f,'active')!=='0',videoIds:readLinks(f),updatedAt:nowISO()};
  delete doc.id;if(isNew)doc.createdAt=nowISO();
  if(isNew&&doc.active&&list('goals').filter(x=>x.active!==false).length>=4&&!(await ask('You already have 4 active goals. Add another active one?','Add it',false)))return;
  const r=await save('goals',isNew?uid():g.id,doc,'Goal saved');if(r)closeSheet(sh)});
}
export function goalDetail(id){
 const sh=openSheet('Goal','',{refresh:s=>fill(s)});
 function fill(s){const g=S.goals.get(id);if(!g){closeSheet(s);return}const p=goalProgress(g);
  const obs=(g.obs||[]).slice().sort((a,b)=>b.date.localeCompare(a.date));
  s.body.innerHTML=`<h3 style="font-size:28px">${esc(g.title)}</h3><div class="muted">${g.type==='skill'?'Skill goal':'Consistency goal'}${g.active===false?' · paused':''}${g.target?' · target '+esc(fmtD(g.target,{month:'short',day:'numeric',year:'numeric'})):''}</div>
  <div class="card" style="margin-top:12px"><div class="tt">${esc(p.line)}</div>${p.pct!=null?`<div class="prog"><i style="width:${p.pct}%;animation:none;margin:0"></i></div>`:''}</div>
  ${kv('Success looks like',g.def)}
  <div class="sec"><h2>Dated notes</h2><button class="link" data-act="gobs" data-id="${esc(id)}">+ Add</button></div>
  ${obs.length?obs.map((o,i)=>`<div class="card"><div class="row" style="justify-content:space-between"><span class="pill ${o.kind==='measured'?'planned':'modified'}">${o.kind==='measured'?'Measured result':'Parent observation'}</span><span class="small muted">${esc(fmtD(o.date))}</span></div>${o.kind==='measured'?`<div class="tt" style="margin-top:6px">${esc(o.value)} ${esc(o.unit||'')}</div>`:''}${o.note?`<div style="margin-top:4px;white-space:pre-wrap">${esc(o.note)}</div>`:''}<button class="link" data-act="gobsdel" data-id="${esc(id)}" data-k="${esc(o.k)}">Remove</button></div>`).join(''):'<div class="empty">No notes yet. Add what you see, dated, and keep measured results separate.</div>'}
  ${(g.videoIds||[]).length?`<div class="kv"><b>Linked videos</b>${g.videoIds.filter(v=>S.videos.has(v)).map(v=>`<button class="link" data-act="vopen" data-id="${esc(v)}">${esc(vidTitle(v))}</button>`).join('<br>')}</div>`:''}
  <div class="grid2" style="margin-top:16px"><button class="btn w" data-act="gedit" data-id="${esc(id)}">Edit</button><button class="btn danger w" data-act="gdel" data-id="${esc(id)}">Delete</button></div>`}
 fill(sh);
}
export function addObs(id){
 const sh=openSheet('Add a dated note',`<form class="f" novalidate><div class="fl">Type</div>${chips('kind',[['observation','Parent observation'],['measured','Measured result']],['observation'])}
 <label>Date<input type="date" name="date" value="${todayStr()}"></label><div id="mx" style="display:none" class="grid2"><label>Value<input name="value" inputmode="decimal" placeholder="e.g. 7"></label><label>Unit<input name="unit" placeholder="e.g. of 10 line drives"></label></div>
 <label>Note<textarea name="note" placeholder="What you saw"></textarea></label><div class="savebar"><button class="btn p big" type="submit">Save note</button></div></form>`,{sticky:true});
 const f=$('form',sh.body);$('[data-chips=kind]',f).addEventListener('click',()=>setTimeout(()=>$('#mx',f).style.display=getChip(f,'kind')==='measured'?'grid':'none'));
 f.addEventListener('submit',async e=>{e.preventDefault();const g=S.goals.get(id);if(!g)return;const kind=getChip(f,'kind');
  if(kind==='measured'&&!val(f,'value')){toast('Enter the measured value.','warn');return}
  const o={k:uid(),kind,date:val(f,'date')||todayStr(),value:val(f,'value'),unit:val(f,'unit'),note:val(f,'note')};
  const doc={...g,obs:[...(g.obs||[]),o],updatedAt:nowISO()};delete doc.id;const r=await save('goals',id,doc,'Note saved');if(r)closeSheet(sh)});
}
