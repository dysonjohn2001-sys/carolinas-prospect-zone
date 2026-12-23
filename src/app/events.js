/* One click dispatcher keyed on data-act, plus input, change and keyboard handlers. */
import {addAnalysisDrill,analyzeClip,planFromAnalysis} from '../coach/review.js';
import {isDone} from '../core/constants.js';
import {addDays,monStart,nowISO,todayStr,wkStart} from '../core/dates.js';
import {tickItem} from '../core/diamond.js';
import {$,$$,esc} from '../core/dom.js';
import {ask,closeAll,closeSheet,sheets,topSheet} from '../core/sheets.js';
import {S,list} from '../core/state.js';
import {toast} from '../core/toast.js';
import {ls} from '../core/util.js';
import {assets,db} from '../store/services.js';
import {remove,save} from '../store/writes.js';
import {clipDetail,clipEditor,compareClips,dropUnfinished,unfinishedUpload} from '../views/clips.js';
import {fileIds,warm} from '../video/files.js';
import {drillDetail,drillEditor,drillToWorkout} from '../views/drills.js';
import {addObs,goalDetail,goalEditor} from '../views/goals.js';
import {startWorkout} from '../views/live.js';
import {pickDrill,pickVideo} from '../views/pickers.js';
import {render,renderBody} from '../views/render.js';
import {settingsSheet,syncInfo} from '../views/settings.js';
import {batchImport,replaceLink,videoDetail,videoEditor,videoTo} from '../views/videos.js';
import {itemRow,quickLog,workoutDetail,workoutEditor} from '../views/workouts.js';

const ACT={
 tab:b=>{S.tab=b.dataset.v;closeAll();render();scrollTo(0,0)},
 vcoach:()=>{S.tab='progress';S.pseg='clips';closeAll();render();scrollTo(0,0);if(guard())clipEditor(null,{analyze:true})},
 goto:b=>{S.tab=b.dataset.v;if(b.dataset.seg)S.pseg=b.dataset.seg;closeAll();render();scrollTo(0,0)},
 mode:b=>{S.mode=b.dataset.v;ls.set('cpz-mode',S.mode);closeAll();render();scrollTo(0,0)},
 close:()=>closeSheet(),
 settings:()=>settingsSheet(),syncinfo:()=>syncInfo(),
 quick:()=>guard()&&quickLog(),
 wnew:b=>guard()&&workoutEditor(null,{date:b.dataset.date}),
 wopen:b=>workoutDetail(b.dataset.id),
 wedit:b=>{const w=S.workouts.get(b.dataset.id);if(w)workoutEditor(w)},
 wcopy:b=>{const w=S.workouts.get(b.dataset.id);if(w)workoutEditor(w,{copy:true})},
 wdel:async b=>{if(await ask('Delete this workout? This can\'t be undone.')){const r=await remove('workouts',b.dataset.id,'Workout deleted');if(r)closeSheet()}},
 wmark:async b=>{const w=S.workouts.get(b.dataset.id);if(!w)return;const doc={...w,status:b.dataset.v,updatedAt:nowISO()};if(isDone(doc))doc.completedAt=nowISO();delete doc.id;await save('workouts',w.id,doc,b.dataset.v==='skipped'?'Marked skipped — that\'s okay':'Marked completed')},
 start:b=>guard()&&startWorkout(b.dataset.id),
 tick:async b=>{if(!guard())return;const w=S.workouts.get(b.dataset.id);if(!w)return;const doc=tickItem(w,+b.dataset.i,nowISO());S.workouts.set(w.id,{...doc,id:w.id});renderBody();await save('workouts',w.id,doc,null)},
 wseg:b=>{S.wseg=b.dataset.v;render()},
 wk:b=>{const n=+b.dataset.v;S.wk=n?addDays(S.wk||wkStart(todayStr()),n):null;renderBody()},
 dnew:()=>guard()&&drillEditor(),dopen:b=>drillDetail(b.dataset.id),
 dedit:b=>{const d=S.drills.get(b.dataset.id);if(d)drillEditor(d)},
 ddel:async b=>{const used=list('workouts').filter(w=>(w.items||[]).some(i=>i.drillId===b.dataset.id)).length;if(await ask(`Delete this drill?${used?` It stays listed by name in ${used} workout${used>1?'s':''}.`:''}`)){const r=await remove('drills',b.dataset.id,'Drill deleted');if(r)closeSheet()}},
 d2w:b=>guard()&&drillToWorkout(b.dataset.id),
 dlink:async b=>{const d=S.drills.get(b.dataset.id);const v=await pickVideo();if(!v||!d)return;if((d.videoIds||[]).includes(v.id)){toast('Already linked.');return}const doc={...d,videoIds:[...(d.videoIds||[]),v.id],updatedAt:nowISO()};delete doc.id;await save('drills',d.id,doc,'Video linked')},
 dcat:b=>{S.dcat=b.dataset.v;$$('[data-act=dcat]').forEach(x=>x.setAttribute('aria-pressed',x===b));renderBody()},
 vnew:()=>guard()&&videoEditor(),vbatch:()=>guard()&&batchImport(),vopen:b=>videoDetail(b.dataset.id),
 vedit:b=>{const v=S.videos.get(b.dataset.id);if(v)videoEditor(v)},
 vreplace:b=>replaceLink(b.dataset.id),
 vunav:async b=>{const v=S.videos.get(b.dataset.id);if(!v)return;const doc={...v,unavailable:!v.unavailable,updatedAt:nowISO()};delete doc.id;await save('videos',v.id,doc,doc.unavailable?'Marked unavailable — notes kept':'Marked available')},
 vdel:async b=>{const n=list('drills').filter(d=>(d.videoIds||[]).includes(b.dataset.id)).length;if(await ask(`Delete this video and its notes?${n?` It will be unlinked from ${n} drill${n>1?'s':''}.`:''}`)){const r=await remove('videos',b.dataset.id,'Video deleted');if(r)closeSheet()}},
 v2:b=>videoTo(b.dataset.id,b.dataset.t),
 vf:b=>{S.vf=b.dataset.v;$$('[data-act=vf]').forEach(x=>x.setAttribute('aria-pressed',x===b));renderBody()},
 pseg:b=>{S.pseg=b.dataset.v;S.pref=null;render()},
 pnav:b=>{const t=todayStr(),m=S.pseg==='month';const a=S.pref||(m?monStart(t):wkStart(t));S.pref=m?(()=>{const x=new Date(a+'T12:00:00Z');x.setUTCMonth(x.getUTCMonth()+ +b.dataset.v);return x.toISOString().slice(0,10)})():addDays(a,7*+b.dataset.v);renderBody()},
 gnew:()=>guard()&&goalEditor(),gopen:b=>goalDetail(b.dataset.id),gedit:b=>{const g=S.goals.get(b.dataset.id);if(g)goalEditor(g)},
 gdel:async b=>{if(await ask('Delete this goal and its notes?')){const r=await remove('goals',b.dataset.id,'Goal deleted');if(r)closeSheet()}},
 gobs:b=>addObs(b.dataset.id),
 gobsdel:async b=>{const g=S.goals.get(b.dataset.id);if(!g||!(await ask('Remove this note?','Remove')))return;const doc={...g,obs:(g.obs||[]).filter(o=>o.k!==b.dataset.k),updatedAt:nowISO()};delete doc.id;await save('goals',g.id,doc,'Note removed')},
 jnew:b=>guard()&&clipEditor(null,{analyze:!!b.dataset.an}),jan:async b=>{if(!guard())return;await warm(S.journal.get(b.dataset.id));analyzeClip(b.dataset.id)},adrill:b=>addAnalysisDrill(b.dataset.id,b.dataset.a,b.dataset.i),aplan:b=>planFromAnalysis(b.dataset.id,b.dataset.a),jopen:async b=>{S.jorig=null;await warm(S.journal.get(b.dataset.id));clipDetail(b.dataset.id)},
 jq:b=>{S.jorig=S.jorig===b.dataset.id?null:b.dataset.id;S.filesTick++;renderBody();sheets.forEach(s=>s.refresh&&s.refresh(s))},
 jstar:async b=>{const j=S.journal.get(b.dataset.id);if(!j||!assets||!assets.star)return;try{await assets.star(j.assetId,!j.starred)}catch(e){toast(e&&e.status?e.message:'No connection. The star was not changed.','err');return}const doc={...j,starred:!j.starred,updatedAt:nowISO()};delete doc.id;await save('journal',j.id,doc,doc.starred?'Starred. The full-size video is kept.':'Star removed')},
 jdrop:async()=>{const r=unfinishedUpload();if(!r||!(await ask('Discard the unfinished upload? What was sent is removed.','Discard')))return;try{await assets.delete(r.fileId)}catch{/* the daily clean-up removes it within a week */}dropUnfinished();renderBody()},jedit:b=>{const j=S.journal.get(b.dataset.id);if(j){closeSheet();clipEditor(j)}},
 jdel:async b=>{const j=S.journal.get(b.dataset.id);if(!j||!(await ask('Delete this clip'+(j.assetId?' and its uploaded video':'')+'? This can\'t be undone.')))return;
  if(j.assetId&&assets){try{for(const fid of fileIds(j))await assets.delete(fid)}catch(e){toast('Couldn\'t delete the video file: '+(e&&e.message||'error')+'. Notes kept.','err');return}}
  const r=await remove('journal',j.id,'Clip deleted');if(r)closeSheet()},
 jpick:b=>{const id=b.dataset.id;S.jsel=S.jsel.includes(id)?S.jsel.filter(x=>x!==id):[...S.jsel,id].slice(-2);renderBody()},
 jclear:()=>{S.jsel=[];renderBody()},jcmp:async()=>{await warm(...S.jsel.map(id=>S.journal.get(id)));compareClips()},
 additem:async b=>{const f=b.closest('form');const d=await pickDrill();if(d)$('.items',f).insertAdjacentHTML('beforeend',itemRow({drillId:d.id,name:d.name,sets:d.sets,reps:d.reps}))},
 addcustom:b=>{const f=b.closest('form');$('.items',f).insertAdjacentHTML('beforeend',itemRow({}));const r=$$('.item',f).pop();$('input',r).focus()},
 delrow:b=>b.closest('.item').remove(),
 linkvid:async b=>{const fld=b.closest('[data-field]');const v=await pickVideo();if(!v)return;if($(`[data-vid="${CSS.escape(v.id)}"]`,fld)){toast('Already linked.');return}b.parentElement.insertAdjacentHTML('beforebegin',`<span class="lchip" data-vid="${esc(v.id)}">${esc(v.title||v.url)}<button type="button" data-act="unlink" aria-label="Remove">×</button></span>`)},
 unlink:b=>b.closest('.lchip').remove(),
};
function guard(){if(!db){toast(S.noDb?'Storage isn\'t available in this view.':'Still connecting — try again in a moment.','warn');return false}return true}
document.addEventListener('click',e=>{
 const c=e.target.closest('.chip');
 if(c&&c.closest('[data-chips]')){const g=c.closest('[data-chips]');if(g.dataset.multi)c.setAttribute('aria-pressed',c.getAttribute('aria-pressed')!=='true');else{const on=c.getAttribute('aria-pressed')==='true';$$('.chip',g).forEach(x=>x.setAttribute('aria-pressed','false'));c.setAttribute('aria-pressed',on&&g.dataset.clear?'false':'true')}return}
 const b=e.target.closest('[data-act]');if(!b)return;const f=ACT[b.dataset.act];if(f){e.preventDefault();f(b,e)}
});
document.addEventListener('input',e=>{const id=e.target.id;
 if(id==='hq'){S.hq=e.target.value;renderBody()}if(id==='dq'){S.dq=e.target.value;renderBody()}if(id==='vq'){S.vq=e.target.value;renderBody()}});
document.addEventListener('change',e=>{if(e.target.id==='vcat'){S.vcat=e.target.value;renderBody()}if(e.target.id==='jcat'){S.jcat=e.target.value;renderBody()}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sheets.length)closeSheet(topSheet())});
