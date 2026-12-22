/* Review screen and result rendering. Holds no prompt text: the reviewer service builds and sends the request. */
import {cleanResult} from './sanitize.js';
import {CATN} from '../core/constants.js';
import {fmtD,nowISO,todayStr} from '../core/dates.js';
import {$,esc} from '../core/dom.js';
import {chips,getChip,kv,val} from '../core/forms.js';
import {fmtSecs} from '../core/links.js';
import {ask,closeAll,openSheet} from '../core/sheets.js';
import {S,list} from '../core/state.js';
import {toast} from '../core/toast.js';
import {uid} from '../core/util.js';
import {reviewer} from '../store/services.js';
import {save} from '../store/writes.js';
import {blobUrl,isVid} from '../video/files.js';
import {grabFrames} from '../video/frames.js';
import {render} from '../views/render.js';
import {workoutDetail} from '../views/workouts.js';

export const canAnalyze=()=>!!reviewer;
const FOCUS_OPTS=[['auto','Let the coach decide'],['hitting','Hitting'],['fielding','Fielding'],['throwing','Throwing'],['pitching','Pitching'],['running','Baserunning']];
const ANGLES=[['side','Side (facing his chest)'],['behind','Behind / catcher view'],['front','Front'],['other','Other / game camera']];
const findDrill=name=>name&&list('drills').find(d=>d.name.trim().toLowerCase()===String(name).trim().toLowerCase());
export function renderAnalysis(a,clipId){const r=a.result;
 return `<div class="card" style="border:2px solid var(--acc)"><div class="row" style="justify-content:space-between"><span class="tt">Coach's read</span><span class="pill ${r.confidence==='high'?'completed':r.confidence==='medium'?'planned':'modified'}">${esc(r.confidence)} confidence</span></div>
 <p style="margin:8px 0">${esc(r.summary)}</p>${r.viewNote?`<p class="small muted" style="margin:0">${esc(r.viewNote)}</p>`:''}
 <div class="small muted" style="margin-top:6px">${esc(fmtD(a.date))} · ${esc(a.focus==='auto'?'auto focus':CATN[a.focus]||a.focus)} · ${a.frames} frames from ${esc(fmtSecs(a.start))}–${esc(fmtSecs(a.end))}</div></div>
 ${r.mainFix?`<div class="card hero" style="padding:16px"><div class="k">Main fix</div><div class="tt" style="color:#fff;margin-top:4px">${esc(r.mainFix)}</div></div>`:''}
 ${r.strengths.length?`<div class="kv"><b>What's working</b>${r.strengths.map(s=>`<div>✓ ${esc(s)}</div>`).join('')}</div>`:''}
 ${r.findings.length?`<div class="kv"><b>What the frames show</b></div>${r.findings.sort((x,y)=>x.priority-y.priority).map(f=>`<div class="card"><div class="tt">${esc(f.title)}</div><div class="small" style="margin-top:4px"><b>Evidence:</b> ${esc(f.evidence)}</div><div class="small muted" style="margin-top:4px">${esc(f.why)}</div></div>`).join('')}`:''}
 ${r.drills.length?`<div class="sec"><h2>Drills</h2>${clipId?`<button class="link" data-act="aplan" data-id="${esc(clipId)}" data-a="${esc(a.id)}">Plan a workout</button>`:''}</div>${r.drills.map((d,i)=>{const ex=findDrill(d.existingDrill)||findDrill(d.name);return `<div class="card"><div class="row" style="justify-content:space-between"><span class="tt">${esc(d.name)}</span><span class="small muted">${d.sets?esc(d.sets)+' × ':''}${esc(d.reps??'')}</span></div>${d.how?`<p class="small" style="margin:6px 0">${esc(d.how)}</p>`:''}${d.kid?`<p class="small" style="margin:6px 0"><b>Say:</b> ${esc(d.kid)}</p>`:''}${d.cues?`<p class="small" style="margin:6px 0"><b>Cues:</b> ${esc(d.cues)}</p>`:''}${d.mistakes?`<p class="small muted" style="margin:6px 0">Watch for: ${esc(d.mistakes)}</p>`:''}${clipId?(ex?`<button class="link" data-act="dopen" data-id="${esc(ex.id)}">In your library: ${esc(ex.name)}</button>`:`<button class="btn sm" data-act="adrill" data-id="${esc(clipId)}" data-a="${esc(a.id)}" data-i="${i}">+ Add to drill library</button>`):''}</div>`}).join('')}`:''}
 ${r.cues.length?`<div class="kv"><b>Cues</b>${r.cues.map(c=>`<span class="pill">${esc(c)}</span>`).join('')}</div>`:''}
 ${kv('What to tell your player',r.tellPlayer)}${kv('Next video',r.nextVideo)}
 <p class="small muted">AI review of still frames — a coaching aid, not a medical or professional evaluation. Trust what you see in person.</p>`}
function drillFromAnalysis(d,j){return {name:d.name,category:d.category,focus:[],goal:'',instructions:d.how,kid:d.kid,equip:[],dose:[d.sets&&d.sets+' sets',d.reps&&d.reps+' reps'].filter(Boolean).join(' × '),sets:d.sets,reps:d.reps,cues:d.cues,mistakes:d.mistakes,notes:`From the video coach review of "${j.title||'clip'}" (${j.date}).`,videoIds:[],createdAt:nowISO(),updatedAt:nowISO()}}
function getAnalysis(clipId,aid){const j=S.journal.get(clipId);return j&&(j.analyses||[]).find(a=>a.id===aid)}
export async function addAnalysisDrill(clipId,aid,i){const j=S.journal.get(clipId),a=getAnalysis(clipId,aid);if(!a)return;const d=a.result.drills[+i];if(!d||findDrill(d.name)){toast('Already in your library.');return}
 await save('drills',uid(),drillFromAnalysis(d,j),'Added to drill library')}
export async function planFromAnalysis(clipId,aid){const j=S.journal.get(clipId),a=getAnalysis(clipId,aid);if(!a)return;const ds=a.result.drills;
 const missing=ds.filter(d=>!(findDrill(d.existingDrill)||findDrill(d.name)));
 if(!(await ask(`Plan a workout for today with ${ds.length} drill${ds.length>1?'s':''}?${missing.length?` ${missing.length} new drill${missing.length>1?'s':''} will be added to your library.`:''}`,'Plan it',false)))return;
 const items=[];for(const d of ds){let ex=findDrill(d.existingDrill)||findDrill(d.name);let id=ex&&ex.id;if(!ex){id=uid();const r=await save('drills',id,drillFromAnalysis(d,j),'Drill added');if(!r)return}items.push({id:uid(),drillId:id,name:ex?ex.name:d.name,sets:d.sets,reps:d.reps,done:false})}
 const cats=[...new Set(ds.map(d=>d.category))];
 const w={date:todayStr(),title:'Video coach: '+(a.result.mainFix||'fix plan').slice(0,60),status:'planned',cats,items,equip:[],cues:a.result.cues.join(' · '),notes:`From the video coach review of "${j.title||'clip'}" (${j.date}).`,videoIds:[],createdAt:nowISO(),updatedAt:nowISO()};
 const wid=uid();const r=await save('workouts',wid,w,'Workout planned for today');if(r){closeAll();S.tab='home';render();workoutDetail(wid)}}
export function analyzeClip(id,fallback){
 const j0=S.journal.get(id)||fallback;if(!j0)return;
 if(!canAnalyze()){toast('The video coach isn\'t available in this view.','warn');return}
 if(!j0.assetId){toast('Upload the video file to analyze it — linked videos can\'t be read by the app.','warn');return}
 const still=!isVid(j0);const maxN=Math.min(12,(reviewer.limits&&reviewer.limits.maxFrames)||10);let mark={s:null,e:null};let ctl=null;
 const sh=openSheet('Video coach',`${still?`<img src="${blobUrl(j0)}" alt="" style="width:100%;border-radius:12px">`:`<div class="clip"><video id="cv" controls playsinline muted preload="auto" src="${blobUrl(j0)}"></video></div>
 <div class="small muted" style="margin:6px 0">For the best read, mark one swing or one play (2–6 seconds). Pause on the start and tap Mark start, then the end.</div>
 <div class="grid2"><button class="btn w" data-m="s">Mark start</button><button class="btn w" data-m="e">Mark end</button></div><div id="mk" class="small" style="margin-top:6px">Using the whole clip.</div>`}
 <form class="f" novalidate><div class="fl">Look at</div>${chips('focus',FOCUS_OPTS,[j0.category&&FOCUS_OPTS.some(x=>x[0]===j0.category)?j0.category:'auto'])}
 <div class="fl">Camera angle</div>${chips('angle',ANGLES,['side'])}
 ${still?'':`<div class="fl">Frames to send</div>${chips('n',[6,8,10,12].filter(x=>x<=maxN).map(x=>[x,x+' frames']),[Math.min(10,maxN)])}`}
 <label>Anything specific? <span class="hint">optional</span><textarea name="q" placeholder="e.g. Is he still diving on low pitches?" style="min-height:60px"></textarea></label>
 <div class="savebar"><button class="btn p big" type="submit">Analyze</button></div></form><div id="ast"></div><div id="ares"></div>`,{full:true,sticky:true,onClose:()=>ctl&&ctl.abort()});
 const cv=$('#cv',sh.body),mk=$('#mk',sh.body);
 sh.body.addEventListener('click',e=>{const m=e.target.closest('[data-m]');if(!m||!cv)return;mark[m.dataset.m]=cv.currentTime;if(mark.s!=null&&mark.e!=null&&mark.e<=mark.s)mark.e=null;mk.textContent=`Start ${mark.s!=null?fmtSecs(mark.s)+'.'+String(Math.round((mark.s%1)*10)):'beginning'} → End ${mark.e!=null?fmtSecs(mark.e)+'.'+String(Math.round((mark.e%1)*10)):'end of clip'}`});
 const f=$('form',sh.body),st=$('#ast',sh.body),res=$('#ares',sh.body);
 f.addEventListener('submit',async e=>{e.preventDefault();const btn=$('[type=submit]',f);btn.disabled=true;res.innerHTML='';
  const j=S.journal.get(id)||j0;const o={focus:getChip(f,'focus')||'auto',angle:getChip(f,'angle')||'other',q:val(f,'q')};let frames;
  try{
   if(still){const b=await (await fetch(blobUrl(j))).blob();frames=[{t:0,blob:b,url:URL.createObjectURL(b)}]}
   else{const n=+getChip(f,'n')||Math.min(10,maxN);st.innerHTML='<div class="small">Grabbing frames…</div><div class="prog"><i></i></div>';
    frames=await grabFrames(blobUrl(j),{start:mark.s,end:mark.e,count:n,onProg:(i,t)=>{st.innerHTML=`<div class="small">Grabbing frame ${i} of ${t}…</div><div class="prog"><i></i></div>`}})}
  }catch(err){st.innerHTML=`<div class="card small" style="color:var(--err)">${esc(err.message||'Couldn\'t read the video.')} Try a shorter clip, or record in "Most Compatible" format (iPhone: Settings → Camera → Formats).</div>`;btn.disabled=false;return}
  st.innerHTML=`<div class="fl">What the coach sees</div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:4px">${frames.map((x,i)=>`<figure style="margin:0"><img src="${x.url}" alt="Frame ${i+1}" style="width:100%;border-radius:6px;display:block"><figcaption class="small muted">${i+1} · ${x.t.toFixed(1)}s</figcaption></figure>`).join('')}</div>
   <div class="card" style="margin-top:10px"><div class="row" style="justify-content:space-between"><span id="th">Coach is reviewing… this can take 1–2 minutes.</span><button class="btn sm" id="stop">Stop</button></div><div class="prog"><i></i></div></div>`;
  ctl=new AbortController();$('#stop',st).onclick=()=>ctl.abort();
  let raw;try{raw=await reviewer.review({clip:j,options:o,frames:frames.map(x=>({t:x.t,blob:x.blob})),drillNames:list('drills').map(d=>d.name).slice(0,80),signal:ctl.signal,onText:()=>{const t=$('#th',st);if(t)t.textContent='Writing up the review…'}})}
  catch(err){const c=err&&err.code;const msg=c==='cancelled'?'Stopped.':c==='not_granted'||c==='sampling_disabled'?'The video coach is turned off for this app.':c==='rate_limited'?'You\'ve hit a usage limit for now. Try again later.':c==='image_rejected'?'One of the frames was rejected. Try a different part of the clip.':c==='invalid_json'?'The review came back in the wrong format. Tap Analyze to try again.':c==='refused'?'The coach couldn\'t review this clip. Try a different clip.':'Something went wrong reaching the coach. Tap Analyze to try again.';
   $('.card',st)?.remove();res.innerHTML=`<div class="card small" style="color:${c==='cancelled'?'inherit':'var(--err)'}">${esc(msg)}</div>`;btn.disabled=false;return}
  $('.card',st)?.remove();
  const a={id:uid(),date:todayStr(),at:nowISO(),focus:o.focus,angle:o.angle,q:o.q,frames:frames.length,start:frames[0].t,end:frames[frames.length-1].t,result:cleanResult(raw)};
  const cur=S.journal.get(id)||j;const doc={...cur,analyses:[...(cur.analyses||[]),a].slice(-6),updatedAt:nowISO()};delete doc.id;
  const r=await save('journal',id,doc,'Analysis saved to the clip');
  res.innerHTML=renderAnalysis(a,r?id:null)+(r?'':'<p class="small" style="color:var(--err)">Not saved — copy what you need, or try again when you\'re connected.</p>');res.scrollIntoView({behavior:'smooth',block:'start'});btn.disabled=false;btn.textContent='Analyze again';
 });
}
