/* View registry and the render loop. */
import {$,$$} from '../core/dom.js';
import {sheets} from '../core/sheets.js';
import {S} from '../core/state.js';
import {db} from '../store/services.js';
import {loadingCard} from '../ui/parts.js';

let rq=0;
export function schedule(){if(rq)return;rq=requestAnimationFrame(()=>{rq=0;renderBody();sheets.forEach(s=>s.refresh&&s.refresh(s))})}
export const VIEWS={};
const TITLES={home:'Today',workouts:'Workouts',drills:'Drills',videos:'Videos',progress:'Progress'};
export function render(){
 document.body.classList.toggle('player',S.mode==='player');
 $$('.mode button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===S.mode));
 $$('#nav button').forEach(b=>{if(b.dataset.v===S.tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 const v=S.mode==='player'?VIEWS.player:VIEWS[S.tab];
 const name=S.account&&S.account.player;
 $('#title').textContent=S.mode==='player'?(name?`Hi, ${name}!`:'Hi there!'):TITLES[S.tab]||'Today';
 $('#view').innerHTML=(v.shell?v.shell():'')+'<div id="vb"></div>';
 renderBody();
}
export function renderBody(){
 const vb=$('#vb');if(!vb)return;
 const v=S.mode==='player'?VIEWS.player:VIEWS[S.tab];
 if(!db&&!S.noDb){vb.innerHTML=loadingCard({label:'Loading your workouts, drills and videos'})+loadingCard({label:'Loading',lines:3});return}
 if(S.noDb){vb.innerHTML='<div class="empty"><b>Storage isn\'t available here</b>Storage could not start in this browser. Nothing can be saved, so editing is turned off.</div>';return}
 vb.innerHTML=v.body();
 slideRunner(vb);
}
/* The runner slides from where it stood to where it stands now. With "reduce motion" on, the stylesheet makes it a jump. */
let lastSpot='';
function slideRunner(vb){
 const r=$('.cz-runner',vb);if(!r){lastSpot='';return}
 const to=r.style.transform;
 if(lastSpot&&lastSpot!==to){r.style.transition='none';r.style.transform=lastSpot;r.getBoundingClientRect();r.style.transition='';r.style.transform=to}
 lastSpot=to;
}
