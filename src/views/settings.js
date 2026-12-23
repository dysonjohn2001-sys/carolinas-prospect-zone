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
import {retryPend,save} from '../store/writes.js';
import {importSheet} from './import.js';

export function settingsSheet(){
 const s=settings();const stamp=todayStr();
 const sh=openSheet('Settings & export',`<div class="fl">Weekly workout target</div>${chips('tgt',[1,2,3,4,5,6,7].map(n=>[n,n]),[s.weeklyTarget||3])}
 <p class="small muted">Used for the week tracker and "weeks on plan" milestone. Rest days never count against your player.</p>
 <div class="sec"><h2>Export</h2></div>
 <button class="btn w" data-x="wcsv">Workout records (.csv)</button><button class="btn w" style="margin-top:8px" data-x="vcsv">Video library with URLs & notes (.csv)</button><button class="btn w" style="margin-top:8px" data-x="all">Full backup (.json)</button>
 ${S.account&&S.account.role!=='parent'?'<div class="sec"><h2>Old records</h2></div><button class="btn w" data-x="import">Bring in a Baseball Lab backup</button>':''}
 <div class="sec"><h2>Privacy</h2></div>${S.account?`<p class="small">Signed in as ${esc(S.account.email)}. Workouts, drills, videos, goals and clip notes are saved to your team's private storage. Clip files and the sample review stay on this phone for now.</p><button class="btn w" data-x="signout">Sign out</button>`:`<p class="small">This is demo mode. Everything you enter stays in this browser on this device and is not sent anywhere. Clearing this site's data erases it.</p>`}
 <p class="small muted">Dates use Eastern Time (America/New_York). You see "Saved" only after a save is confirmed.</p>`);
 $('[data-chips=tgt]',sh.body).addEventListener('click',async()=>{await new Promise(r=>setTimeout(r));const n=+getChip(sh.body,'tgt');const cur=S.meta.get('settings')||{};const doc={...cur,weeklyTarget:n,updatedAt:nowISO()};delete doc.id;await save('meta','settings',doc,'Target set to '+n+' a week')});
 sh.body.addEventListener('click',e=>{const x=e.target.closest('[data-x]');if(!x)return;
  if(x.dataset.x==='signout'&&S.account)S.account.signOut();
  if(x.dataset.x==='import'&&S.account){closeSheet(sh);importSheet()}
  if(x.dataset.x==='wcsv')exportFile(`prospect-zone-workouts-${stamp}.csv`,workoutsCSV());
  if(x.dataset.x==='vcsv')exportFile(`prospect-zone-video-library-${stamp}.csv`,videosCSV());
  if(x.dataset.x==='all')exportFile(`prospect-zone-backup-${stamp}.json`,JSON.stringify({exportedAt:nowISO(),timeZone:TZ,...Object.fromEntries(COLLS.map(c=>[c,list(c)]))},null,2));});
}
export function syncInfo(){
 const ps=Object.entries(pend);
 const sh=openSheet('Saving status',`${S.noDb?'<p>Storage isn\'t connected in this view, so nothing can be saved.</p>':''}${S.err?`<p style="color:var(--amber-text)">Sync error: ${esc(S.err)}</p>`:''}${ps.length?ps.map(([id,p])=>`<div class="card"><div class="tt">${esc(p.coll)} · ${p.data?esc(p.data.title||p.data.name||p.data.date||'entry'):'delete'}</div><div class="meta">${p.state==='failed'?'Not saved: '+esc(p.err||''):'Waiting for the server to confirm'}</div><button class="link" data-d="${esc(id)}">Discard</button></div>`).join('')+'<button class="btn p big" data-r="1">Retry now</button>':'<p>Everything you\'ve entered has been confirmed by the server.</p>'}<p class="small muted">Pending saves keep their own ID, so retrying never creates duplicates.</p>`);
 sh.body.addEventListener('click',async e=>{if(e.target.closest('[data-r]')){closeSheet(sh);await retryPend();toast(Object.keys(pend).length?'Some saves still pending.':'All saved ✓',Object.keys(pend).length?'warn':'')}
  const d=e.target.closest('[data-d]');if(d&&await ask('Discard this unsaved change? It will be lost.','Discard')){delete pend[d.dataset.d];savePend();updSync();closeSheet(sh)}});
}
