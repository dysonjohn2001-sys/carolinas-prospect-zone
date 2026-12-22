/* View registry and the render loop. */
import {$,$$} from '../core/dom.js';
import {sheets} from '../core/sheets.js';
import {S} from '../core/state.js';
import {db} from '../store/services.js';

let rq=0;
export function schedule(){if(rq)return;rq=requestAnimationFrame(()=>{rq=0;renderBody();sheets.forEach(s=>s.refresh&&s.refresh(s))})}
export const VIEWS={};
export function render(){
 document.body.classList.toggle('player',S.mode==='player');
 $$('.mode button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===S.mode));
 $$('#nav button').forEach(b=>b.toggleAttribute('aria-current',b.dataset.v===S.tab)||b.dataset.v===S.tab&&b.setAttribute('aria-current','page'));
 const v=S.mode==='player'?VIEWS.player:VIEWS[S.tab];
 $('#view').innerHTML=(v.shell?v.shell():'')+'<div id="vb"></div>';
 renderBody();
}
export function renderBody(){
 const vb=$('#vb');if(!vb)return;
 const v=S.mode==='player'?VIEWS.player:VIEWS[S.tab];
 if(!db&&!S.noDb){vb.innerHTML='<div class="empty"><b>Loading your lab…</b>Connecting to your saved data.</div>';return}
 if(S.noDb){vb.innerHTML='<div class="empty"><b>Storage isn\'t available here</b>Storage could not start in this browser. Nothing can be saved, so editing is turned off.</div>';return}
 vb.innerHTML=v.body();
}
