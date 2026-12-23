/* Progress tab: week, month, goals and clips. */
import {unfinishedUpload} from './clips.js';
import {mb} from '../video/shrink.js';
import {ICONS} from '../ui/parts.js';
import {canAnalyze} from '../coach/review.js';
import {CATN,CATS} from '../core/constants.js';
import {addDays,fmtD,monEnd,monStart,todayStr,wkStart} from '../core/dates.js';
import {esc} from '../core/dom.js';
import {S,list,settings} from '../core/state.js';
import {rangeStats} from '../core/stats.js';
import {goalCard,weekDots} from './cards.js';
import {VIEWS} from './render.js';

VIEWS.progress={shell(){return `<div class="seg">${[['week','Week'],['month','Month'],['goals','Goals'],['clips','Video coach']].map(([v,l])=>`<button data-act="pseg" data-v="${v}" aria-pressed="${S.pseg===v}">${l}</button>`).join('')}</div>`},
 body(){
 if(S.pseg==='goals')return goalsBody();
 if(S.pseg==='clips')return clipsBody();
 const t=todayStr(),month=S.pseg==='month';
 const a=S.pref||(month?monStart(t):wkStart(t)),b=month?monEnd(a):addDays(a,6);
 const st=rangeStats(a,b);
 const byCat=CATS.map(([c,l])=>[l,st.done.filter(w=>(w.cats||[]).includes(c)).length,st.done.filter(w=>(w.cats||[]).includes(c)).reduce((s,w)=>s+(+w.duration||0),0)]).filter(x=>x[1]);
 const mx=Math.max(1,...byCat.map(x=>x[2]||x[1]));
 const ratedR=st.done.filter(w=>w.effort||w.confidence||w.enjoyment);
 const avg=k=>{const r=st.done.filter(w=>w[k]);return r.length?(r.reduce((s,w)=>s+w[k],0)/r.length).toFixed(1):'–'};
 let weeksBlock='';
 if(month){const tgt=settings().weeklyTarget||3;let w0=wkStart(a);const rows=[];while(w0<=b){const s=rangeStats(w0,addDays(w0,6));rows.push(`<div class="b"><span>Wk of ${esc(fmtD(w0,{month:'short',day:'numeric'}))}</span><span class="t"><i style="width:${Math.min(100,s.sessions/tgt*100)}%"></i></span><span>${s.sessions}/${tgt}</span></div>`);w0=addDays(w0,7)}weeksBlock=`<div class="sec"><h2>Weekly plan</h2></div><div class="card bars">${rows.join('')}</div>`}
 return `<div class="wk"><button class="navbtn" data-act="pnav" data-v="-1" aria-label="Previous">${ICONS.back}</button><b>${month?esc(fmtD(a,{month:'long',year:'numeric'})):esc(fmtD(a,{month:'short',day:'numeric'}))+' – '+esc(fmtD(b,{month:'short',day:'numeric'}))}</b><button class="navbtn" data-act="pnav" data-v="1" aria-label="Next">${ICONS.next}</button></div>
 <div class="stats"><div class="stat"><b>${st.sessions}</b><span>sessions done</span></div><div class="stat"><b>${st.min}</b><span>minutes</span></div><div class="stat"><b>${st.reps}</b><span>drill reps</span></div><div class="stat"><b>${st.pitches}</b><span>pitches${st.throws?' · '+st.throws+' other throws':''}</span></div></div>
 <p class="small muted">Planned and not yet done: ${st.planned.length} · Skipped: ${st.skipped.length}. Reps are a record of work, not a grade — quality and consistency matter more than volume.</p>
 ${month?'':`<div class="card">${weekDots(a)}</div>`}
 <div class="sec"><h2>By category</h2><span class="small muted">minutes</span></div>
 ${byCat.length?`<div class="card bars">${byCat.map(([l,n,m])=>`<div class="b"><span>${esc(l)}</span><span class="t"><i style="width:${(m||n)/mx*100}%"></i></span><span>${m||n+'×'}</span></div>`).join('')}</div>`:'<div class="empty">No completed sessions in this period.</div>'}
 ${weeksBlock}
 <div class="sec"><h2>How it felt</h2><span class="small muted">${ratedR.length} rated session${ratedR.length===1?'':'s'}</span></div>
 <div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="stat"><b>${avg('effort')}</b><span>effort (1–5)</span></div><div class="stat"><b>${avg('confidence')}</b><span>confidence</span></div><div class="stat"><b>${avg('enjoyment')}</b><span>fun</span></div></div>
 <p class="small muted">Self-ratings are optional and just for reflection.</p>`;
}};
function goalsBody(){const gs=list('goals').sort((a,b)=>(b.active!==false)-(a.active!==false)||(a.target||'').localeCompare(b.target||''));const act=gs.filter(g=>g.active!==false).length;
 return `<button class="btn p big" data-act="gnew" style="margin-bottom:12px">+ New goal</button>${act>4?'<p class="small muted">Tip: 2–4 active goals keeps things focused. You can pause the rest.</p>':''}${gs.length?gs.map(goalCard).join(''):'<div class="empty"><b>No goals yet</b>Try a consistency goal like “3 planned sessions a week” and one skill goal with a clear definition of success.</div>'}`}
/* An upload that stopped part-way. The same file has to be picked again: a web page cannot keep hold of a file across a reload. */
function unfinishedCard(){const r=unfinishedUpload();if(!r)return '';
 return `<section class="cz-notice" data-unfinished><p><b>An upload didn't finish.</b> ${esc(r.src.name)}, ${esc(mb(r.src.size))}. Choose the same file again and it carries on from where it stopped. It is kept for 7 days.</p><button class="btn p big" data-act="jnew">Finish the upload</button><button class="link" data-act="jdrop">Discard it</button></section>`}
function clipsBody(){
 const cs=list('journal').filter(j=>S.jcat==='all'||j.category===S.jcat).sort((a,b)=>b.date.localeCompare(a.date)||(b.createdAt||'').localeCompare(a.createdAt||''));
 S.jsel=S.jsel.filter(id=>S.journal.has(id));
 return `<div class="card hero" style="padding:18px"><div class="k">Video coach</div><h2 style="font-size:30px;margin:4px 0 6px">Upload a clip, get a coach's read</h2><p style="margin:0 0 12px">Practice or game video. You'll get what's working, the main fix, drills for your gear and cues for your player.</p><button class="btn p big" data-act="jnew" data-an="1">Upload & analyze</button></div>
 ${unfinishedCard()}
 ${canAnalyze()?'':'<p class="small muted">The video coach isn\'t available in this view.</p>'}
 <p class="small muted">Your player's own videos — kept separate from training links.</p>
 <button class="btn big w" data-act="jnew" style="margin-bottom:12px">+ Add a clip without analysis</button>
 <label class="small muted" style="display:block;margin-bottom:10px">Category <select id="jcat" style="margin-top:4px">${[['all','All categories'],...CATS].map(([v,l])=>`<option value="${v}"${S.jcat===v?' selected':''}>${esc(l)}</option>`).join('')}</select></label>
 ${S.jsel.length?`<div class="card row" style="justify-content:space-between"><span>${S.jsel.length} of 2 picked to compare</span><span class="row">${S.jsel.length===2?'<button class="btn p sm" data-act="jcmp">Compare side by side</button>':''}<button class="btn sm" data-act="jclear">Clear</button></span></div>`:''}
 ${cs.length?cs.map(j=>{const d=S.drills.get(j.drillId);const sel=S.jsel.includes(j.id);return `<div class="card"><div class="row" style="justify-content:space-between"><span class="tt">${esc(j.title||'Clip')}</span><span class="muted small">${esc(fmtD(j.date))}</span></div><div class="meta">${esc([CATN[j.category],d&&d.name].filter(Boolean).join(' · '))}</div><div class="row" style="margin-top:10px"><button class="btn sm" data-act="jopen" data-id="${esc(j.id)}">Open${(j.analyses||[]).length?' · '+j.analyses.length+' review'+(j.analyses.length>1?'s':''):''}</button>${j.assetId?`<button class="btn sm" data-act="jan" data-id="${esc(j.id)}">Analyze</button>`:''}${j.assetId?`<button class="btn sm ${sel?'p':''}" data-act="jpick" data-id="${esc(j.id)}" aria-pressed="${sel}">${sel?'Picked':'Pick to compare'}</button>`:''}</div></div>`}).join(''):'<div class="empty"><b>No clips yet</b>Upload a short practice video or paste a link to one. Add what went well and one thing to work on next.</div>'}`;
}
