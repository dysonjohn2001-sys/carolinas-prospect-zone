/* Clip editor, clip detail and side-by-side compare. */
import {analyzeClip,canAnalyze,renderAnalysis} from '../coach/review.js';
import {CATN,CATS} from '../core/constants.js';
import {fmtD,nowISO,todayStr} from '../core/dates.js';
import {$,$$,esc,safeHref} from '../core/dom.js';
import {chips,getChip,kv,val} from '../core/forms.js';
import {fmtSecs,parseUrl} from '../core/links.js';
import {closeSheet,openSheet} from '../core/sheets.js';
import {S,list} from '../core/state.js';
import {toast} from '../core/toast.js';
import {uid} from '../core/util.js';
import {assets} from '../store/services.js';
import {save} from '../store/writes.js';
import {blobUrl} from '../video/files.js';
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
    clearInterval(tk);stEl.innerHTML='<div class="small">Upload finished. Saving details…</div>';
   }else{const p=parseUrl(val(f,'url'));if(!p){toast('Paste a valid link.','warn');return}doc.url=p.url;doc.platform=p.platform}
  }
  btn.disabled=true;const nid=isNew?uid():j.id;const r=await save('journal',nid,doc,'Clip saved');if(r){if(purl)URL.revokeObjectURL(purl);closeSheet(sh);if(isNew&&doc.assetId&&getChip(f,'an')==='1')analyzeClip(nid,{...doc,id:nid})}else btn.disabled=false;
 });
}
export function clipDetail(id){
 let last=null;
 const sh=openSheet('Clip','',{refresh:s=>{const j=S.journal.get(id);if(!j){closeSheet(s);return}if(j!==last)fill(s)}});
 function fill(sh){const j=S.journal.get(id);if(!j)return;last=j;const d=S.drills.get(j.drillId);const h=safeHref(j.url);const an=(j.analyses||[]).slice().reverse();
 sh.body.innerHTML=`<h3 style="font-size:26px">${esc(j.title||'Clip')}</h3><div class="muted">${esc([fmtD(j.date,{weekday:'short',month:'short',day:'numeric',year:'numeric'}),CATN[j.category],d&&d.name].filter(Boolean).join(' · '))}</div>
 <div class="clip" style="margin:12px 0">${j.assetId?(/^image\//.test(j.contentType||'')?`<img src="${esc(blobUrl(j))}" alt="${esc(j.title||'clip')}" style="width:100%;border-radius:12px">`:`<video controls playsinline preload="metadata" src="${esc(blobUrl(j))}"></video>`):h?`<a class="btn p big" href="${h}" target="_blank" rel="noopener">Open video ↗</a>`:''}</div>
 ${j.assetId?`<button class="btn p big" data-act="jan" data-id="${esc(id)}">${an.length?'Analyze again':'Get a coach\'s analysis'}</button>`:'<p class="small muted">Linked videos can\'t be analyzed. Upload the file to use the video coach.</p>'}
 ${kv('What went well',j.wentWell)}${kv('One thing to work on next',j.workOn)}${kv('Coaching feedback',j.feedback)}
 ${an.length?`<div class="sec"><h2>Coach reviews</h2></div>${an.map((a,i)=>i===0?renderAnalysis(a,id):`<details class="card"><summary class="tt" style="cursor:pointer">${esc(fmtD(a.date))} · ${esc((a.result.mainFix||a.result.summary||'').slice(0,90))}</summary>${renderAnalysis(a,id)}</details>`).join('')}`:''}
 <div class="grid2" style="margin-top:16px"><button class="btn w" data-act="jedit" data-id="${esc(id)}">Edit notes</button><button class="btn danger w" data-act="jdel" data-id="${esc(id)}">Delete clip</button></div>`;}
 fill(sh);
}
export function compareClips(){
 const [a,b]=S.jsel.map(id=>S.journal.get(id)).sort((x,y)=>x.date.localeCompare(y.date));if(!a||!b)return;
 const sh=openSheet('Side by side',`<div class="cmp">${[a,b].map(j=>`<div><div class="small"><b>${esc(fmtD(j.date,{month:'short',day:'numeric',year:'numeric'}))}</b> ${esc(j.title||'')}</div><video playsinline muted preload="metadata" src="${esc(blobUrl(j))}" controls></video></div>`).join('')}</div>
 <div class="grid2" style="margin-top:12px"><button class="btn w" data-c="play">Play both</button><button class="btn w" data-c="pause">Pause both</button><button class="btn w" data-c="restart">Restart both</button><button class="btn w" data-c="slow">Slow-mo: off</button></div>
 <p class="small muted">Line up the start points with each video's own slider first. For an AI coach's read on one clip, open it and tap Analyze.</p>`,{full:true});
 const vs=$$('video',sh.body);let slow=false;
 sh.body.addEventListener('click',e=>{const c=e.target.closest('[data-c]');if(!c)return;const k=c.dataset.c;
  if(k==='play')vs.forEach(v=>v.play().catch(()=>{}));if(k==='pause')vs.forEach(v=>v.pause());if(k==='restart')vs.forEach(v=>{v.currentTime=0;v.play().catch(()=>{})});
  if(k==='slow'){slow=!slow;vs.forEach(v=>v.playbackRate=slow?.5:1);c.textContent='Slow-mo: '+(slow?'½ speed':'off')}});
}
