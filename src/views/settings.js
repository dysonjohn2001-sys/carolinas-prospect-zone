/* Settings, exports and the saving-status sheet. */
import {COLLS} from '../core/constants.js';
import {TZ,nowISO,todayStr} from '../core/dates.js';
import {$,esc} from '../core/dom.js';
import {exportFile,videosCSV,workoutsCSV} from '../core/exports.js';
import {chips,getChip} from '../core/forms.js';
import {ask,closeSheet,openSheet} from '../core/sheets.js';
import {S,list,settings} from '../core/state.js';
import {toast} from '../core/toast.js';
import {pend,savePend} from '../store/pending.js';
import {updSync} from '../store/sync.js';
import {assets} from '../store/services.js';
import {retryPend,save} from '../store/writes.js';
import {importSheet} from './import.js';

export function settingsSheet(){
 const s=settings();const stamp=todayStr();
 const sh=openSheet('Settings & export',`<div class="fl">Weekly workout target</div>${chips('tgt',[1,2,3,4,5,6,7].map(n=>[n,n]),[s.weeklyTarget||3])}
 <p class="small muted">Used for the week tracker and "weeks on plan" milestone. Rest days never count against your player.</p>
 <div class="sec"><h2>Export</h2></div>
 <button class="btn w" data-x="wcsv">Workout records (.csv)</button><button class="btn w" style="margin-top:8px" data-x="vcsv">Video library with URLs & notes (.csv)</button><button class="btn w" style="margin-top:8px" data-x="all">Full backup (.json)</button>
 ${S.account&&S.account.role!=='parent'?'<div class="sec"><h2>Old records</h2></div><button class="btn w" data-x="import">Bring in a Baseball Lab backup</button>':''}
 ${S.account&&S.account.role!=='parent'&&assets&&assets.storage?'<div class="sec"><h2>Team video storage</h2></div><div id="meter"><p class="small muted" role="status">Checking…</p></div>':''}
 ${S.account&&assets&&assets.consent?'<div class="sec"><h2>Stored video</h2></div><div id="consent"><p class="small muted" role="status">Checking…</p></div>':''}
 <div class="sec"><h2>Privacy</h2></div>${S.account?`<p class="small">Signed in as ${esc(S.account.email)}. Workouts, drills, videos, goals, clips and clip notes are saved to your team's private storage. The review is still a sample and stays on this phone.</p><button class="btn w" data-x="signout">Sign out</button>`:`<p class="small">This is demo mode. Everything you enter stays in this browser on this device and is not sent anywhere. Clearing this site's data erases it.</p>`}
 <p class="small muted">Dates use Eastern Time (America/New_York). You see "Saved" only after a save is confirmed.</p>`);
 const cons=$('#consent',sh.body);if(cons){const who=S.account.player||'this player';const draw=c=>{cons.innerHTML=c.video?`<p class="small">A parent or guardian agreed on ${esc(new Date(c.video.givenAt).toLocaleDateString('en-US',{timeZone:TZ,month:'short',day:'numeric',year:'numeric'}))} to store video of ${esc(who)} with the team.</p>${c.canGive?'<button class="btn w" data-x="unconsent">Stop storing video and delete stored clips</button>':''}`:`<p class="small">No video of ${esc(who)} is stored. A parent or guardian is asked before the first clip is added.</p>`};
  assets.consent().then(draw).catch(()=>{cons.innerHTML='<p class="small muted">This can\'t be checked right now.</p>'});
  cons.addEventListener('click',async e=>{if(!e.target.closest('[data-x=unconsent]'))return;e.stopPropagation();if(!(await ask(`Stop storing video of ${who}? Every stored clip and photo of ${who} is deleted from the team's storage. Notes and reviews stay. This can't be undone.`,'Stop and delete')))return;try{draw(await assets.setConsent(false));toast('Stored video deleted.')}catch(err){toast(err&&err.status?err.message:'No connection. Nothing was changed.','err')}})}
 const meter=$('#meter',sh.body);if(meter)assets.storage('v1/teams/'+S.account.teamId).then(m=>{meter.innerHTML=meterCard(m)}).catch(()=>{meter.innerHTML='<p class="small muted">Storage can\'t be checked right now.</p>'});
 $('[data-chips=tgt]',sh.body).addEventListener('click',async()=>{await new Promise(r=>setTimeout(r));const n=+getChip(sh.body,'tgt');const cur=S.meta.get('settings')||{};const doc={...cur,weeklyTarget:n,updatedAt:nowISO()};delete doc.id;await save('meta','settings',doc,'Target set to '+n+' a week')});
 sh.body.addEventListener('click',e=>{const x=e.target.closest('[data-x]');if(!x)return;
  if(x.dataset.x==='signout'&&S.account)S.account.signOut();
  if(x.dataset.x==='import'&&S.account){closeSheet(sh);importSheet()}
  if(x.dataset.x==='wcsv')exportFile(`prospect-zone-workouts-${stamp}.csv`,workoutsCSV());
  if(x.dataset.x==='vcsv')exportFile(`prospect-zone-video-library-${stamp}.csv`,videosCSV());
  if(x.dataset.x==='all')exportFile(`prospect-zone-backup-${stamp}.json`,JSON.stringify({exportedAt:nowISO(),timeZone:TZ,...Object.fromEntries(COLLS.map(c=>[c,list(c)]))},null,2));});
}
/*
 * How full the team's shared video storage is. Sizes are in the gigabytes the
 * storage provider bills in (1 GB = 1,000,000,000 bytes). The app stops at its
 * own limit, well under the free 10 GB, and says so here.
 */
const size=b=>b<1e9?Math.round(b/1e6)+' MB':(b/1e9).toFixed(1)+' GB';
export function meterCard(m){
 const pct=Math.min(100,Math.round(m.usedBytes/m.poolBytes*100));
 const day=t=>new Date(t).toLocaleDateString('en-US',{timeZone:TZ,month:'short',day:'numeric',year:'numeric'});
 const note=m.locked?'Uploads are locked: storage is close to its limit. Delete clips you no longer need. Uploads open again after the next nightly check.':m.level==='nearly_full'?'Storage is nearly full. Delete clips you no longer need. Old full-size videos are removed first; small copies stay.':m.level==='filling'?'Storage is filling up. The oldest full-size videos are removed first; small copies stay.':'';
 return `<section class="cz-card" data-level="${esc(m.locked?'locked':m.level)}"><p><b>${esc(size(m.usedBytes))} of ${esc(size(m.poolBytes))} used</b> (${pct}%) · ${m.files} file${m.files===1?'':'s'}</p><div class="prog"><i style="animation:none;margin:0;width:${pct}%"></i></div>${note?`<p class="cz-fix" style="margin:0">${esc(note)}</p>`:''}
 <p class="cz-caption">The app stops at ${esc(size(m.poolBytes))} so the free ${esc(size(m.freeTierBytes))} is never reached. ${m.checkedAt?`Checked against the storage itself on ${esc(day(m.checkedAt))}: ${esc(size(m.bucketBytes))} there.`:'The first nightly check has not run yet.'}</p>
 <p class="cz-caption">Full-size videos: ${esc(size(m.originalsBytes))} of ${esc(size(m.originalsPoolBytes))}. Each is kept up to 60 days unless starred.</p>
 <p class="cz-caption">Uploads this month: ${Number(m.opsThisMonth).toLocaleString('en-US')} of ${Number(m.opsLimit).toLocaleString('en-US')} storage steps.</p>
 <p class="cz-caption">${m.lastBackupAt?'Last weekly backup of the team\'s records: '+esc(day(m.lastBackupAt))+'.':'No backup of the team\'s records has been written yet. The first one is written overnight.'}</p></section>`;
}
export function syncInfo(){
 const ps=Object.entries(pend);
 const sh=openSheet('Saving status',`${S.noDb?'<p>Storage isn\'t connected in this view, so nothing can be saved.</p>':''}${S.err?`<p style="color:var(--amber-text)">Sync error: ${esc(S.err)}</p>`:''}${ps.length?ps.map(([id,p])=>`<div class="card"><div class="tt">${esc(p.coll)} · ${p.data?esc(p.data.title||p.data.name||p.data.date||'entry'):'delete'}</div><div class="meta">${p.state==='failed'?'Not saved: '+esc(p.err||''):'Waiting for the server to confirm'}</div><button class="link" data-d="${esc(id)}">Discard</button></div>`).join('')+'<button class="btn p big" data-r="1">Retry now</button>':'<p>Everything you\'ve entered has been confirmed by the server.</p>'}<p class="small muted">Pending saves keep their own ID, so retrying never creates duplicates.</p>`);
 sh.body.addEventListener('click',async e=>{if(e.target.closest('[data-r]')){closeSheet(sh);await retryPend();toast(Object.keys(pend).length?'Some saves still pending.':'All saved ✓',Object.keys(pend).length?'warn':'')}
  const d=e.target.closest('[data-d]');if(d&&await ask('Discard this unsaved change? It will be lost.','Discard')){delete pend[d.dataset.d];savePend();updSync();closeSheet(sh)}});
}
