/* Clip editor, clip detail and side-by-side compare. */
import {analyzeClip,canAnalyze,renderAnalysis} from '../coach/review.js';
import {CATN,CATS} from '../core/constants.js';
import {fmtD,nowISO,todayStr} from '../core/dates.js';
import {$,$$,esc,safeHref} from '../core/dom.js';
import {chips,getChip,kv,val} from '../core/forms.js';
import {fmtSecs,parseUrl} from '../core/links.js';
import {ask,closeSheet,openSheet} from '../core/sheets.js';
import {S,list} from '../core/state.js';
import {toast} from '../core/toast.js';
import {ls,uid} from '../core/util.js';
import {assets} from '../store/services.js';
import {save} from '../store/writes.js';
import {MAX_UPLOAD_BYTES,PLAYBACK_MAX_BYTES,SMALL_MAX_BYTES} from '../store/file-store.js';
import {blobUrl,hasOriginal,posterUrl} from '../video/files.js';
import {makePlayback,makePoster} from '../video/playback.js';
import {schedule} from './render.js';
import {MAX_KEEP,MAX_PICK,STORE_MAX,mb,shrinkVideo} from '../video/shrink.js';

export function clipEditor(src,o={}){
 const j=src?JSON.parse(JSON.stringify(src)):{date:todayStr(),category:'hitting'};const isNew=!src;
 const ds=list('drills').sort((a,b)=>a.name.localeCompare(b.name));
 const sh=openSheet(isNew?'Add a clip':'Edit clip',`<form class="f" novalidate>
 ${isNew?`<div class="fl">Source</div>${chips('src',[...(assets?[['upload','Upload a video']]:[]),['link','Paste a link']],[assets?'upload':'link'])}
 <div id="up"><label>Video file <span class="hint">up to 700 MB</span><input type="file" name="file" accept="video/mp4,video/webm,video/quicktime,video/*,image/*"></label><div id="big"></div></div>
 <div id="lk" style="display:none"><label>Link<input name="url" type="url" inputmode="url" placeholder="https://"></label></div>
 ${canAnalyze()?`<div class="fl">After upload</div>${chips('an',[['1','Analyze it'],['0','Just save']],[o.analyze?'1':'0'])}`:''}`:''}
 <div class="grid2"><label>Date<input type="date" name="date" value="${esc(j.date)}"></label><label>Title<input name="title" value="${esc(j.title||'')}" placeholder="e.g. Cage – front leg"></label></div>
 <div class="fl">Category</div>${chips('category',CATS,[j.category])}
 <label>Drill <span class="hint">optional</span><select name="drillId"><option value="">—</option>${ds.map(d=>`<option value="${esc(d.id)}"${d.id===j.drillId?' selected':''}>${esc(d.name)}</option>`).join('')}</select></label>
 <label>What went well<textarea name="wentWell">${esc(j.wentWell||'')}</textarea></label>
 <label>One thing to work on next<textarea name="workOn">${esc(j.workOn||'')}</textarea></label>
 <label>Coaching feedback<textarea name="feedback">${esc(j.feedback||'')}</textarea></label>
 <div id="upst"></div>
 <div class="savebar"><button class="btn p big" type="submit">Save clip</button></div></form>`,{sticky:true});
 const f=$('form',sh.body);
 let big=null,purl=null;
 if(isNew){const sw=()=>{const s=getChip(f,'src');$('#up',f).style.display=s==='upload'?'block':'none';$('#lk',f).style.display=s==='link'?'block':'none'};sw();$('[data-chips=src]',f).addEventListener('click',()=>setTimeout(sw));
  const fi=$('[name=file]',f),bx=$('#big',f);
  fi.addEventListener('change',()=>{big=null;if(purl){URL.revokeObjectURL(purl);purl=null}bx.innerHTML='';const file=fi.files[0];if(!file)return;
   if(file.size>MAX_PICK){bx.innerHTML=`<p class="small" style="color:var(--amber-text)">That file is ${esc(mb(file.size))}. The limit is 700 MB. Trim it in your Photos app first.</p>`;return}
   const img=/^image\//.test(file.type);
   if(assets.remote){bx.innerHTML=remoteNote(file);return}
   if(file.size<=STORE_MAX){bx.innerHTML=`<p class="small muted">${esc(mb(file.size))} — uploads as is.</p>`;return}
   if(img){bx.innerHTML=`<p class="small" style="color:var(--amber-text)">Photos must be under 32 MB.</p>`;return}
   purl=URL.createObjectURL(file);big={s:0,e:null,dur:null};
   bx.innerHTML=`<div class="card" style="margin-top:8px"><div class="small"><b>${esc(mb(file.size))}</b> is over the 32 MB storage limit, so the app will shrink it on this phone before uploading: 720p, no sound. Pick the part to keep (up to 3 minutes). For a video coach review, one swing or play is best.</div><div class="clip" style="margin-top:8px"><video id="bv" controls playsinline muted preload="metadata" src="${purl}"></video></div><div class="grid2" style="margin-top:8px"><button type="button" class="btn w" data-bm="s">Mark start</button><button type="button" class="btn w" data-bm="e">Mark end</button></div><div id="bk" class="small" style="margin-top:6px">Reading the video…</div></div>`;
   const bv=$('#bv',bx),bk=$('#bk',bx);
   const show=()=>{const e=big.e??Math.min(big.dur||0,big.s+MAX_KEEP);const len=e-big.s;bk.innerHTML=`Keeping ${esc(fmtSecs(big.s))} → ${esc(fmtSecs(e))} (${esc(fmtSecs(len))})${len>MAX_KEEP+.5?' — <b style="color:var(--amber-text)">too long, mark 3 minutes or less</b>':''}. Shrinking takes about as long as the part you keep.`};
   bv.addEventListener('loadedmetadata',()=>{big.dur=bv.duration;show()},{once:true});
   bv.addEventListener('error',()=>{bk.innerHTML='<span style="color:var(--amber-text)">This browser can\'t read that video. On iPhone, set Settings → Camera → Formats → Most Compatible, or trim it in Photos.</span>'},{once:true});
   bx.onclick=e=>{const m=e.target.closest('[data-bm]');if(!m)return;const t=bv.currentTime;if(m.dataset.bm==='s'){big.s=t;if(big.e!=null&&big.e<=t)big.e=null}else{if(t<=big.s){toast('The end must be after the start.','warn');return}big.e=t}show()};
  });
 }
 f.addEventListener('submit',async e=>{e.preventDefault();
  const doc={...j,date:val(f,'date')||todayStr(),title:val(f,'title'),category:getChip(f,'category'),drillId:val(f,'drillId')||null,wentWell:val(f,'wentWell'),workOn:val(f,'workOn'),feedback:val(f,'feedback'),updatedAt:nowISO()};delete doc.id;
  const btn=$('[type=submit]',f);
  if(isNew){doc.createdAt=nowISO();const s=getChip(f,'src');
   if(s==='upload'){const file=$('[name=file]',f).files[0];if(!file){toast('Choose a video file.','warn');return}
    if(file.size>MAX_PICK){toast(`That file is ${mb(file.size)}. The limit is 700 MB.`,'err');return}
    if(assets.remote){if(!(await teamUpload(file,doc,$('#upst',f),btn)))return}else{
    let up=file,upType;const stEl=$('#upst',f);
    if(file.size>STORE_MAX){
     if(/^image\//.test(file.type)){toast('Photos must be under 32 MB.','err');return}
     if(!big||big.dur==null){toast('Wait for the video to load, then try again.','warn');return}
     const e2=big.e??Math.min(big.dur,big.s+MAX_KEEP);if(e2-big.s>MAX_KEEP+.5){toast('Mark a part of 3 minutes or less.','warn');return}
     btn.disabled=true;const ctl=new AbortController();
     stEl.innerHTML=`<div class="card"><div class="row" style="justify-content:space-between"><span class="small" id="shp">Shrinking…</span><button type="button" class="btn sm" id="shs">Stop</button></div><div class="prog"><i id="shb" style="animation:none;margin:0;width:0%"></i></div><div class="small muted">Keep this screen open and the phone awake.</div></div>`;
     $('#shs',stEl).onclick=()=>ctl.abort();
     try{const r=await shrinkVideo(purl,{start:big.s,end:e2,signal:ctl.signal,onProg:(t,l)=>{const p=$('#shp',stEl),b=$('#shb',stEl);if(p)p.textContent=`Shrinking… ${fmtSecs(t)} of ${fmtSecs(l)}`;if(b)b.style.width=Math.min(100,t/l*100)+'%'}});
      up=r.blob;upType=r.type;doc.shrunk={fromBytes:file.size,start:big.s,end:e2,w:r.W,h:r.H}}
     catch(err){stEl.innerHTML='';btn.disabled=false;if(err.code!=='cancelled')toast(err.message||'Couldn\'t shrink the video.','err');return}
    }
    btn.disabled=true;const t0=Date.now();const tk=setInterval(()=>{stEl.innerHTML=`<div class="small">Uploading ${mb(up.size)}… ${fmtSecs((Date.now()-t0)/1000)}</div><div class="prog"><i></i></div><div class="small muted">Keep this screen open until it finishes.</div>`},250);
    try{const a=await assets.upload(up,upType?{type:upType}:undefined);doc.assetId=a.id;doc.contentType=a.contentType||upType||file.type;doc.size=a.sizeBytes||up.size}
    catch(err){clearInterval(tk);stEl.innerHTML='';btn.disabled=false;toast(err&&err.code==='too_large'?'Still too big to store (32 MB limit). Mark a shorter part.':'Upload failed: '+(err&&err.message||'connection problem')+'. Nothing was saved.','err');return}
    clearInterval(tk);stEl.innerHTML='<div class="small">Upload finished. Saving details…</div>';}
   }else{const p=parseUrl(val(f,'url'));if(!p){toast('Paste a valid link.','warn');return}doc.url=p.url;doc.platform=p.platform}
  }
  btn.disabled=true;const nid=isNew?uid():j.id;const r=await save('journal',nid,doc,'Clip saved');if(r){if(purl)URL.revokeObjectURL(purl);closeSheet(sh);if(isNew&&doc.assetId&&getChip(f,'an')==='1')analyzeClip(nid,{...doc,id:nid})}else btn.disabled=false;
 });
}
export function clipDetail(id){
 let last=null,tick=S.filesTick;
 const sh=openSheet('Clip','',{refresh:s=>{const j=S.journal.get(id);if(!j){closeSheet(s);return}if(j!==last||tick!==S.filesTick)fill(s)}});
 function fill(sh){const j=S.journal.get(id);if(!j)return;last=j;tick=S.filesTick;const d=S.drills.get(j.drillId);const h=safeHref(j.url);const an=(j.analyses||[]).slice().reverse();
 sh.body.innerHTML=`<h3 style="font-size:26px">${esc(j.title||'Clip')}</h3><div class="muted">${esc([fmtD(j.date,{weekday:'short',month:'short',day:'numeric',year:'numeric'}),CATN[j.category],d&&d.name].filter(Boolean).join(' · '))}</div>
 <div class="clip" style="margin:12px 0">${j.assetId?(/^image\//.test(j.contentType||'')?`<img crossorigin="anonymous" src="${esc(blobUrl(j))}" alt="${esc(j.title||'clip')}" style="width:100%;border-radius:12px">`:`<video controls playsinline preload="metadata" crossorigin="anonymous" src="${esc(blobUrl(j,S.jorig===id))}"${posterUrl(j)?` poster="${esc(posterUrl(j))}"`:''}></video>`):h?`<a class="btn p big" href="${h}" target="_blank" rel="noopener">Open video ↗</a>`:''}</div>
 ${fileNotes(j,id)}
 ${j.assetId?`<button class="btn p big" data-act="jan" data-id="${esc(id)}">${an.length?'Analyze again':'Get a coach\'s analysis'}</button>`:'<p class="small muted">Linked videos can\'t be analyzed. Upload the file to use the video coach.</p>'}
 ${kv('What went well',j.wentWell)}${kv('One thing to work on next',j.workOn)}${kv('Coaching feedback',j.feedback)}
 ${an.length?`<div class="sec"><h2>Coach reviews</h2></div>${an.map((a,i)=>i===0?renderAnalysis(a,id):`<details class="card"><summary class="tt" style="cursor:pointer">${esc(fmtD(a.date))} · ${esc((a.result.mainFix||a.result.summary||'').slice(0,90))}</summary>${renderAnalysis(a,id)}</details>`).join('')}`:''}
 <div class="grid2" style="margin-top:16px"><button class="btn w" data-act="jedit" data-id="${esc(id)}">Edit notes</button><button class="btn danger w" data-act="jdel" data-id="${esc(id)}">Delete clip</button></div>`;}
 fill(sh);
}
export function compareClips(){
 const [a,b]=S.jsel.map(id=>S.journal.get(id)).sort((x,y)=>x.date.localeCompare(y.date));if(!a||!b)return;
 const sh=openSheet('Side by side',`<div class="cmp">${[a,b].map(j=>`<div><div class="small"><b>${esc(fmtD(j.date,{month:'short',day:'numeric',year:'numeric'}))}</b> ${esc(j.title||'')}</div><video playsinline muted preload="metadata" crossorigin="anonymous" src="${esc(blobUrl(j))}" controls></video></div>`).join('')}</div>
 <div class="grid2" style="margin-top:12px"><button class="btn w" data-c="play">Play both</button><button class="btn w" data-c="pause">Pause both</button><button class="btn w" data-c="restart">Restart both</button><button class="btn w" data-c="slow">Slow-mo: off</button></div>
 <p class="small muted">Line up the start points with each video's own slider first. For an AI coach's read on one clip, open it and tap Analyze.</p>`,{full:true});
 const vs=$$('video',sh.body);let slow=false;
 sh.body.addEventListener('click',e=>{const c=e.target.closest('[data-c]');if(!c)return;const k=c.dataset.c;
  if(k==='play')vs.forEach(v=>v.play().catch(()=>{}));if(k==='pause')vs.forEach(v=>v.pause());if(k==='restart')vs.forEach(v=>{v.currentTime=0;v.play().catch(()=>{})});
  if(k==='slow'){slow=!slow;vs.forEach(v=>v.playbackRate=slow?.5:1);c.textContent='Slow-mo: '+(slow?'½ speed':'off')}});
}

/* ---- Stored on the team's server (Sprint 3): whole files up to 700 MB, a small copy with sound, a poster. ---- */
const KEEP_DAYS=7;
const upKey=()=>'cpz-upload:'+((S.account&&S.account.scope)||'demo');
/* The upload that did not finish, if there is one from the last week: { fileId, src:{name,size,modified}, at }. */
export function unfinishedUpload(){const r=ls.get(upKey(),null);if(!r||!r.fileId||Date.now()-r.at>KEEP_DAYS*864e5){if(r)dropUnfinished();return null}return r}
export function dropUnfinished(){try{localStorage.removeItem(upKey())}catch{/* nothing kept */}}
const sameFile=(a,b)=>a&&b&&a.name===b.name&&a.size===b.size&&a.modified===b.modified;
const srcOf=file=>({name:file.name,size:file.size,modified:file.lastModified});
const typeOf=file=>(file.type||({mov:'video/quicktime',mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',heic:'image/heic'})[(file.name.split('.').pop()||'').toLowerCase()]||'').split(';')[0];
function remoteNote(file){
 const img=/^image\//.test(typeOf(file));const r=unfinishedUpload();
 if(img)return file.size>SMALL_MAX_BYTES?'<p class="small" style="color:var(--amber-text)">Photos must be under 32 MB.</p>':`<p class="small muted">${esc(mb(file.size))}. Uploads as it is.</p>`;
 if(r&&sameFile(r.src,srcOf(file)))return `<p class="small"><b>${esc(mb(file.size))}.</b> This picks up the upload you started earlier, from where it stopped.</p>`;
 return file.size>PLAYBACK_MAX_BYTES?`<p class="small"><b>${esc(mb(file.size))}.</b> The whole video uploads, then the phone makes a small copy with sound for quick playback. Wi-Fi is best. The full-size video is kept for up to 60 days; the small copy stays.</p>`:`<p class="small muted">${esc(mb(file.size))}. Uploads as it is, with sound.</p>`;
}
const secsLeft=s=>s==null?'':s<90?'about a minute left':`about ${Math.round(s/60)} min left`;
function progressCard(p,title){
 const pct=p.totalBytes?Math.min(100,p.sentBytes/p.totalBytes*100):0;const paused=p.state==='paused';
 const line=p.state==='finishing'?'Finishing…':`${mb(p.sentBytes)} of ${mb(p.totalBytes)}`;
 const sub=paused?(p.reason==='connection'?'No connection. What was sent is kept. Tap Resume when you are back online.':'Paused. What was sent is kept.'):p.waiting?'Waiting for the connection…':[p.bytesPerSecond?`${(p.bytesPerSecond/1048576).toFixed(1)} MB a second`:'',secsLeft(p.secondsLeft)].filter(Boolean).join(' · ');
 return `<section class="cz-card" data-up="${esc(p.state)}"><h2 class="cz-card__title">${esc(paused?'Upload paused':title)}</h2><p role="status" data-up-line>${esc(line)}</p><div class="prog"><i style="animation:none;margin:0;width:${pct.toFixed(1)}%"></i></div><p class="cz-caption" data-up-sub>${esc(sub)}</p>
 <div class="grid2"><button type="button" class="btn" data-up-act="${paused?'resume':'pause'}">${paused?'Resume':'Pause'}</button><button type="button" class="btn" data-up-act="cancel">Cancel</button></div><p class="cz-caption">Keep this screen open until it finishes.</p></section>`;
}
/* Send one blob with the progress card. Resolves to the stored file, or null when the person cancelled. Throws on a refusal. */
async function sendWithCard(blob,opts,stEl,title){
 const job=assets.upload(blob,{...opts,onProgress:p=>{if(p.state!=='done')stEl.innerHTML=progressCard(p,title)}});
 const tap=e=>{const b=e.target.closest('[data-up-act]');if(!b)return;const a=b.dataset.upAct;if(a==='pause')job.pause();if(a==='resume')job.resume();if(a==='cancel')job.cancel()};
 const online=()=>job.resume();
 stEl.addEventListener('click',tap);window.addEventListener('online',online);
 try{return await job.done}catch(err){if(err&&err.code==='cancelled')return null;throw err}
 finally{stEl.removeEventListener('click',tap);window.removeEventListener('online',online)}
}
/* The privacy page promises that a parent or guardian is asked before a child's clip is stored. This is where they are asked. */
async function guardianAgreed(){
 /* A backend from before video storage answers 404 here: say what that means instead of "Not found". */
 let c;try{c=await assets.consent()}catch(e){toast(e&&e.status===404?"Video storage isn't turned on yet.":e&&e.status?e.message:'No connection. Nothing was uploaded.',e&&e.status===404?'warn':'err');return false}
 if(c.video)return true;
 if(!c.canGive){toast('A parent or guardian has to agree before video of this player is stored. Ask them to add the first clip.','warn');return false}
 const who=(S.account&&S.account.player)||'this player';
 if(!(await ask(`Clips of ${who} will go to your team's private storage. The team's coaches and ${who}'s parents or guardians can see them; nobody else can. A full-size video is kept for up to 60 days, the small copy until you delete it. You can take this back in Settings, which deletes the stored clips.`,'I agree. Store video',false,`Store video of ${who}?`)))return false;
 try{await assets.setConsent(true)}catch(e){toast(e&&e.status?e.message:'No connection. Nothing was uploaded.','err');return false}
 return true;
}
async function teamUpload(file,doc,stEl,btn){
 const type=typeOf(file),img=/^image\//.test(type),src=srcOf(file);
 if(img&&file.size>SMALL_MAX_BYTES){toast('Photos must be under 32 MB.','err');return false}
 if(file.size>MAX_UPLOAD_BYTES){toast(`That file is ${mb(file.size)}. The limit is 700 MB.`,'err');return false}
 if(!(await guardianAgreed()))return false;
 const big=!img&&file.size>PLAYBACK_MAX_BYTES;
 const kept=unfinishedUpload();const resumeId=kept&&sameFile(kept.src,src)?kept.fileId:null;
 if(!resumeId){
  const dup=list('journal').find(x=>sameFile(x.src,src));
  if(dup&&!(await ask(`You already added this file on ${fmtD(dup.date)} (${file.name}, ${mb(file.size)}). Upload it again?`,'Upload again',false)))return false;
  const net=navigator.connection;
  if(file.size>50*1048576&&net&&(net.type==='cellular'||net.saveData)&&!(await ask(`This is a ${mb(file.size)} upload and this phone is not on Wi-Fi. Upload anyway?`,'Upload anyway',false)))return false;
 }
 btn.disabled=true;let lock=null;try{lock=navigator.wakeLock?await navigator.wakeLock.request('screen'):null}catch{lock=null}
 const fail=err=>{stEl.innerHTML='';btn.disabled=false;const gone=err&&err.status===404&&resumeId;if(gone||err&&err.code==='different_file')dropUnfinished();
  toast(gone?'That unfinished upload is no longer on the server. Save again to start it over.':err&&err.status?err.message:'Upload failed: no connection. Nothing was saved.','err');return false};
 try{
  let a;
  try{a=await sendWithCard(file,{type,kind:img?'photo':big?'original':'playback',name:file.name,resumeId,onStart:({id,removedOriginals})=>{if(big)ls.set(upKey(),{fileId:id,src,at:Date.now()});if(removedOriginals)toast('Storage was full, so the oldest full-size video was removed. Its small copy stays.','warn')}},stEl,'Uploading')}
  catch(err){return fail(err)}
  if(!a){dropUnfinished();stEl.innerHTML='';btn.disabled=false;toast('Upload cancelled. Nothing was saved.','warn');return false}
  dropUnfinished();
  doc.assetId=a.id;doc.contentType=a.contentType||type;doc.size=a.sizeBytes||file.size;doc.src=src;if(a.keepUntil)doc.keepUntil=a.keepUntil;
  if(img)return true;
  if(big){
   const ctl=new AbortController();
   stEl.innerHTML=`<section class="cz-card" data-up="copy"><h2 class="cz-card__title">Making the small copy</h2><p role="status" data-up-line>Starting…</p><div class="prog"><i style="animation:none;margin:0;width:0%"></i></div><p class="cz-caption">This copy has sound and plays quickly. The full-size video is already safe.</p><button type="button" class="btn w" data-up-act="skip">Skip the small copy</button></section>`;
   stEl.querySelector('[data-up-act=skip]').onclick=()=>ctl.abort();
   let made=null;
   try{made=await makePlayback(file,{signal:ctl.signal,onProgress:f=>{const l=$('[data-up-line]',stEl),i=$('.prog i',stEl);if(l)l.textContent=`${Math.round(f*100)}% done`;if(i)i.style.width=Math.round(f*100)+'%'}})}catch{made=null}
   if(made){try{const c=await sendWithCard(made.blob,{type:made.type,kind:'playback',name:file.name},stEl,'Uploading the small copy');if(c)doc.playId=c.id}catch{/* the original is stored; the clip plays from it */}}
  }
  stEl.innerHTML='<p class="small" role="status">Saving a still frame…</p>';
  const poster=await makePoster(file);
  if(poster){try{const p=await assets.upload(poster,{type:'image/jpeg',kind:'poster',name:'poster.jpg'}).done;doc.posterId=p.id}catch{/* a clip works without a poster */}}
  stEl.innerHTML='<p class="small" role="status">Upload finished. Saving details…</p>';
  return true;
 }finally{if(lock)lock.release().catch(()=>{})}
}
/* Under the video: which copy is playing, how long the full-size file is kept, and the switch to keep it. */
function fileNotes(j,id){
 if(j.fileLeftBehind&&!j.assetId)return '<p class="small muted">This clip\'s video was not in the backup. Add the clip again from the phone to bring the video in.</p>';
 if(!assets||!assets.remote||!j.assetId||!j.keepUntil)return '';
 if(!hasOriginal(j))return j.playId?'<p class="small muted">The full-size video has been removed. The small copy stays.</p>':'<p class="small muted">The full-size video has been removed.</p>';
 const orig=S.jorig===id;
 return `<p class="small muted">${j.starred?'Full-size video kept: it is starred.':`Full-size video kept until ${esc(fmtD(j.keepUntil.slice(0,10),{month:'short',day:'numeric',year:'numeric'}))}, or until the team's storage needs the room.`}${j.playId?' The small copy stays.':''}</p>
 <div class="${j.playId?'grid2':''}" style="margin-bottom:12px">${j.playId?`<button class="btn sm" data-act="jq" data-id="${esc(id)}" aria-pressed="${orig}">${orig?'Playing: original quality':'Original quality'}</button>`:''}<button class="btn sm w" data-act="jstar" data-id="${esc(id)}" aria-pressed="${!!j.starred}">${j.starred?'Starred: kept':'Star to keep it'}</button></div>`;
}
export function redrawFiles(){S.filesTick=(S.filesTick||0)+1;schedule()}
