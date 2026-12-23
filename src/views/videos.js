/* Videos tab, video detail, editor, replace-link and batch import. */
import {CATN,CATS,STAT,VST,VSTN} from '../core/constants.js';
import {fmtD,nowISO,todayStr} from '../core/dates.js';
import {$,esc,safeHref} from '../core/dom.js';
import {chips,getChip,kv,val} from '../core/forms.js';
import {PLAT,dupOf,fmtSecs,parseStamps,parseUrl,stampLink,thumb} from '../core/links.js';
import {ask,closeSheet,openSheet} from '../core/sheets.js';
import {S,byDate,list} from '../core/state.js';
import {toast} from '../core/toast.js';
import {uid} from '../core/util.js';
import {save} from '../store/writes.js';
import {catLine,vCard} from './cards.js';
import {pickFrom} from './pickers.js';
import {VIEWS} from './render.js';

VIEWS.videos={shell(){return `<div class="grid2" style="margin-bottom:12px"><button class="btn p big" data-act="vnew">+ Add video</button><button class="btn big" data-act="vbatch">Paste a batch</button></div>
 <div class="search"><input type="search" id="vq" placeholder="Search title, coach, tag, goal" value="${esc(S.vq)}" aria-label="Search videos"></div>
 <div class="seg">${[['all','All'],['favorite','Favorites'],['towatch','Unwatched'],['tried','Tried'],['unavail','Broken links']].map(([v,l])=>`<button data-act="vf" data-v="${v}" aria-pressed="${S.vf===v}">${l}</button>`).join('')}</div>
 <label class="small muted" style="display:block;margin-bottom:10px">Category <select id="vcat" style="margin-top:4px">${[['all','All categories'],...CATS].map(([v,l])=>`<option value="${v}"${S.vcat===v?' selected':''}>${esc(l)}</option>`).join('')}</select></label>`},
 body(){
 const q=S.vq.toLowerCase();
 const vs=list('videos').filter(v=>S.vf==='all'||(S.vf==='unavail'?v.unavailable:S.vf==='towatch'?(!v.status||v.status==='towatch'):v.status===S.vf)).filter(v=>S.vcat==='all'||v.category===S.vcat)
  .filter(v=>!q||JSON.stringify([v.title,v.creator,v.tags,v.addresses,v.why,v.cues,v.notes,v.recommendedBy,CATN[v.category],v.platform]).toLowerCase().includes(q)).sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
 return vs.length?vs.map(vCard).join(''):`<div class="empty"><b>${list('videos').length?'No videos match':'One place for every recommended video'}</b>${list('videos').length?'Try another search or filter.':'Paste a YouTube or coach link and add why it matters for your player. Have a list of recommendations? Use “Paste a batch”.'}</div>`;
}};
export function videoDetail(id){
 const sh=openSheet('Training video','',{refresh:s=>fill(s)});
 function fill(s){const v=S.videos.get(id);if(!v){closeSheet(s);return}
  const h=safeHref(v.url);const st=parseStamps(v.stamps);
  const inD=list('drills').filter(d=>(d.videoIds||[]).includes(id)),inW=list('workouts').filter(w=>(w.videoIds||[]).includes(id)),inG=list('goals').filter(g=>(g.videoIds||[]).includes(id));
  s.body.innerHTML=`<div class="vrow">${thumb(v)}<div><h3 style="font-size:26px">${esc(v.title||'Untitled video')}</h3><div class="muted">${esc([v.creator,PLAT[v.platform]?.[1]].filter(Boolean).join(' · '))}</div></div></div>
  ${v.unavailable?'<p class="pill skipped" style="margin-top:10px">Marked unavailable — replace the link below</p>':''}
  <div style="margin:14px 0">${h?`<a class="btn p big" href="${h}" target="_blank" rel="noopener">Open video</a>`:`<div class="card small">Link (not https, so open it by copying): ${esc(v.url)}</div>`}<div class="small muted" style="margin-top:6px">Videos open in YouTube or your browser — they can't play inside this app.</div></div>
  <div class="fl">Status</div>${chips('vstatus',VST,[v.status||'towatch'])}
  ${kv('Category',CATN[v.category])}${kv('Tags',(v.tags||[]).join(', '))}${kv('Skill or issue it addresses',v.addresses)}${kv('Why it was recommended for your player',v.why)}${kv('Coaching cues',v.cues)}
  ${st.length?`<div class="kv"><b>Timestamps</b>${st.map(x=>{const l=x.s!=null?stampLink(v,x.s):null;return `<div>${l?`<a href="${esc(l)}" target="_blank" rel="noopener">${fmtSecs(x.s)}</a> ${esc(x.label)}`:esc(x.raw||x.label)}</div>`}).join('')}</div>`:''}
  ${v.start?kv('Link starts at',fmtSecs(v.start)):''}
  ${kv('Notes',v.notes)}${kv('Recommended by',v.recommendedBy)}${kv('Date added',fmtD(v.dateAdded,{month:'short',day:'numeric',year:'numeric'}))}
  <div class="kv"><b>Linked to</b>${[...inD.map(d=>`<button class="link" data-act="dopen" data-id="${esc(d.id)}">Drill: ${esc(d.name)}</button>`),...inW.map(w=>`<button class="link" data-act="wopen" data-id="${esc(w.id)}">Workout: ${esc(w.title||fmtD(w.date))}</button>`),...inG.map(g=>`<button class="link" data-act="gopen" data-id="${esc(g.id)}">Goal: ${esc(g.title)}</button>`)].join('<br>')||'<div class="muted">Not linked yet</div>'}
  <div class="row" style="margin-top:6px"><button class="btn sm" data-act="v2" data-t="drills" data-id="${esc(id)}">+ Drill</button><button class="btn sm" data-act="v2" data-t="workouts" data-id="${esc(id)}">+ Workout</button><button class="btn sm" data-act="v2" data-t="goals" data-id="${esc(id)}">+ Goal</button></div></div>
  ${(v.oldUrls||[]).length?kv('Previous links',v.oldUrls.map(o=>o.url+' (replaced '+fmtD(o.on)+')').join('\n')):''}
  <div class="grid2" style="margin-top:16px"><button class="btn w" data-act="vedit" data-id="${esc(id)}">Edit</button><button class="btn w" data-act="vreplace" data-id="${esc(id)}">Replace link</button></div>
  <div class="grid2" style="margin-top:10px"><button class="btn w" data-act="vunav" data-id="${esc(id)}">${v.unavailable?'Mark available':'Mark unavailable'}</button><button class="btn danger w" data-act="vdel" data-id="${esc(id)}">Delete</button></div>`;
  $('[data-chips=vstatus]',s.body).addEventListener('click',async e=>{const b=e.target.closest('.chip');if(!b)return;const doc={...S.videos.get(id),status:b.dataset.v,updatedAt:nowISO()};delete doc.id;await save('videos',id,doc,'Marked '+VSTN[b.dataset.v])});
 }
 fill(sh);
}
export function videoEditor(src,o={}){
 const v=src?JSON.parse(JSON.stringify(src)):{status:'towatch',dateAdded:todayStr(),tags:[],category:o.category||'hitting',url:o.url||''};const isNew=!src;
 const sh=openSheet(isNew?'Add a training video':'Edit video',`<form class="f" novalidate>
 <label>Video link<input name="url" type="url" inputmode="url" value="${esc(v.url||'')}" placeholder="Paste a YouTube or training link" ${isNew?'':''}></label><div id="ui" class="small muted"></div>
 <label>Title<input name="title" value="${esc(v.title||'')}" placeholder="Type the video title"></label>
 <label>Coach or creator<input name="creator" value="${esc(v.creator||'')}"></label>
 <div class="fl">Training category</div>${chips('category',CATS,[v.category])}
 <label>Tags <span class="hint">comma separated, e.g. timing, load, head</span><input name="tags" value="${esc((v.tags||[]).join(', '))}"></label>
 <label>Skill or issue it addresses<input name="addresses" value="${esc(v.addresses||'')}"></label>
 <label>Why it was recommended for your player<textarea name="why">${esc(v.why||'')}</textarea></label>
 <label>Simple coaching cues<textarea name="cues">${esc(v.cues||'')}</textarea></label>
 <label>Timestamps <span class="hint">one per line, e.g. 1:23 load early</span><textarea name="stamps">${esc(v.stamps||'')}</textarea></label>
 <label>Notes<textarea name="notes">${esc(v.notes||'')}</textarea></label>
 <div class="grid2"><label>Recommended by<input name="recommendedBy" value="${esc(v.recommendedBy||'')}"></label><label>Date added<input type="date" name="dateAdded" value="${esc(v.dateAdded||todayStr())}"></label></div>
 <div class="fl">Status</div>${chips('status',VST,[v.status||'towatch'])}
 <div class="savebar"><button class="btn p big" type="submit">Save video</button></div></form>`,{sticky:true,focus:isNew&&!o.url});
 const f=$('form',sh.body);const ui=$('#ui',f);
 const check=()=>{const p=parseUrl(val(f,'url'));if(!val(f,'url')){ui.textContent='';return}if(!p){ui.innerHTML='<span style="color:var(--amber-text)">That doesn\'t look like a web link.</span>';return}
  const d=dupOf(p.key,v.id);ui.innerHTML=`Detected: ${esc(PLAT[p.platform][1])}${p.start?' · starts at '+fmtSecs(p.start):''}${d?`<br><b style="color:var(--amber-text)">Already in your library as “${esc(d.title||d.url)}”.</b>`:''}<br>Titles can't be fetched automatically here — type it in.`};
 $('[name=url]',f).addEventListener('input',check);check();
 f.addEventListener('submit',async e=>{e.preventDefault();
  const p=parseUrl(val(f,'url'));if(!p){toast('Paste a valid link (starting with https://).','warn');return}
  const d=dupOf(p.key,v.id);if(d&&!(await ask(`This link is already saved as “${d.title||d.url}”. Save a second copy anyway?`,'Save anyway',false)))return;
  const doc={...v,url:p.url,platform:p.platform,vid:p.vid,start:p.start,key:p.key,title:val(f,'title'),creator:val(f,'creator'),category:getChip(f,'category'),tags:val(f,'tags').split(',').map(s=>s.trim()).filter(Boolean),addresses:val(f,'addresses'),why:val(f,'why'),cues:val(f,'cues'),stamps:val(f,'stamps'),notes:val(f,'notes'),recommendedBy:val(f,'recommendedBy'),dateAdded:val(f,'dateAdded')||todayStr(),status:getChip(f,'status')||'towatch',updatedAt:nowISO()};
  delete doc.id;if(isNew)doc.createdAt=nowISO();
  const id=isNew?uid():v.id;const btn=$('[type=submit]',f);btn.disabled=true;
  const r=await save('videos',id,doc,'Video saved');if(r){closeSheet(sh);if(o.after)o.after(id)}else btn.disabled=false;
 });
}
export function replaceLink(id){
 const v=S.videos.get(id);if(!v)return;
 const sh=openSheet('Replace link',`<p class="small muted">Your title, notes, cues and links to drills stay the same. The old link is kept in history.</p><form class="f" novalidate><label>New link<input name="url" type="url" inputmode="url" placeholder="https://"></label><div id="ui" class="small muted"></div><div class="savebar"><button class="btn p big" type="submit">Replace link</button></div></form>`,{focus:true});
 const f=$('form',sh.body);
 f.addEventListener('submit',async e=>{e.preventDefault();const p=parseUrl(val(f,'url'));if(!p){toast('Paste a valid link.','warn');return}
  const d=dupOf(p.key,id);if(d&&!(await ask(`That link is already saved as “${d.title||d.url}”. Use it here too?`,'Use it',false)))return;
  const doc={...v,oldUrls:[...(v.oldUrls||[]),{url:v.url,on:todayStr()}],url:p.url,platform:p.platform,vid:p.vid,start:p.start,key:p.key,unavailable:false,updatedAt:nowISO()};delete doc.id;
  const r=await save('videos',id,doc,'Link replaced');if(r)closeSheet(sh)});
}
export function batchImport(){
 const sh=openSheet('Paste a batch of videos',`<p class="small muted">Paste links with notes — for example, recommendations you copied from a chat or text. Each line with a link starts a new video; lines under it become its notes. Nothing is imported until you review it.</p>
 <form class="f" novalidate><label>Links and notes<textarea name="txt" style="min-height:160px" placeholder="https://youtu.be/... Load early drill&#10;Good for timing at the cage&#10;https://youtube.com/watch?v=... Front side"></textarea></label>
 <div class="grid2"><label>Recommended by<input name="by" placeholder="e.g. Coach Mike"></label><label>Category<select name="cat">${CATS.map(([v,l])=>`<option value="${v}">${esc(l)}</option>`).join('')}</select></label></div>
 <button class="btn big w" type="submit" style="margin-top:12px">Review before import</button></form><div id="prev"></div>`,{sticky:true});
 const f=$('form',sh.body);let rows=[];
 f.addEventListener('submit',e=>{e.preventDefault();rows=[];let cur=null;
  for(const line of val(f,'txt').split('\n')){const m=line.match(/https?:\/\/[^\s)<>\]]+/);
   if(m){const p=parseUrl(m[0].replace(/[.,;]+$/,''));if(!p)continue;const rest=line.replace(m[0],'').replace(/^[\s\-–—:•*\d.)]+|[\s\-–—:]+$/g,'').trim();cur={p,title:rest,notes:[]};rows.push(cur)}
   else if(cur&&line.trim())cur.notes.push(line.trim().replace(/^[-•*]\s*/,''));}
  const seen=new Set();rows.forEach(r=>{r.dup=dupOf(r.p.key);r.inBatch=seen.has(r.p.key);seen.add(r.p.key);r.on=!r.dup&&!r.inBatch});
  drawPrev()});
 function drawPrev(){$('#prev',sh.body).innerHTML=rows.length?`<div class="sec"><h2>${rows.length} found</h2></div>${rows.map((r,i)=>`<div class="prev ${r.dup||r.inBatch?'dup':''}"><label class="row" style="gap:10px;font-weight:700"><input type="checkbox" data-i="${i}" ${r.on?'checked':''} style="width:24px;height:24px"> Import</label><input data-t="${i}" value="${esc(r.title)}" placeholder="Title" style="margin:8px 0" aria-label="Title"><div class="small muted" style="overflow-wrap:anywhere">${esc(r.p.url)}</div>${r.notes.length?`<div class="small" style="margin-top:4px">${esc(r.notes.join(' / '))}</div>`:''}${r.dup?`<div class="small" style="color:var(--amber-text);font-weight:700">Already saved as “${esc(r.dup.title||r.dup.url)}”</div>`:''}${r.inBatch?'<div class="small" style="color:var(--amber-text);font-weight:700">Duplicate inside this batch</div>':''}</div>`).join('')}<button class="btn p big" data-imp="1">Import selected</button><div id="ip" class="small muted" style="margin-top:8px"></div>`:'<div class="empty">No links found. Make sure each link starts with http.</div>'}
 sh.body.addEventListener('change',e=>{if(e.target.dataset.i!=null)rows[+e.target.dataset.i].on=e.target.checked});
 sh.body.addEventListener('input',e=>{if(e.target.dataset.t!=null)rows[+e.target.dataset.t].title=e.target.value});
 sh.body.addEventListener('click',async e=>{if(!e.target.closest('[data-imp]'))return;const go=rows.filter(r=>r.on);if(!go.length){toast('Nothing selected.','warn');return}
  const b=e.target.closest('[data-imp]');b.disabled=true;let ok=0;const by=val(f,'by'),cat=val(f,'cat');
  for(const r of go){$('#ip',sh.body).textContent=`Importing ${ok+1} of ${go.length}…`;
   const doc={url:r.p.url,platform:r.p.platform,vid:r.p.vid,start:r.p.start,key:r.p.key,title:r.title,creator:'',category:cat,tags:[],addresses:'',why:'',cues:'',stamps:'',notes:r.notes.join('\n'),recommendedBy:by,dateAdded:todayStr(),status:'towatch',createdAt:nowISO(),updatedAt:nowISO()};
   const res=await save('videos',uid(),doc,'Imported');if(!res){$('#ip',sh.body).textContent=`Stopped after ${ok} of ${go.length}. Fix the connection and import the rest.`;b.disabled=false;return}ok++}
  toast(`Imported ${ok} video${ok>1?'s':''}`);closeSheet(sh)});
}
export async function videoTo(vid,type){
 const items=type==='drills'?list('drills').sort((a,b)=>a.name.localeCompare(b.name)):type==='goals'?list('goals'):list('workouts').sort((a,b)=>byDate(b,a)).slice(0,60);
 const x=await pickFrom(type==='drills'?'Link to drill':type==='goals'?'Link to goal':'Link to workout',items,i=>`<div class="tt">${esc(i.name||i.title||catLine(i)||'Workout')}</div><div class="meta">${esc(i.date?fmtD(i.date)+' · '+(STAT.find(s=>s[0]===i.status)||[])[1]:'')}</div>`,i=>JSON.stringify([i.name,i.title,i.date]));
 if(!x)return;if((x.videoIds||[]).includes(vid)){toast('Already linked.');return}
 const doc={...x,videoIds:[...(x.videoIds||[]),vid],updatedAt:nowISO()};delete doc.id;await save(type,x.id,doc,'Linked');
}
