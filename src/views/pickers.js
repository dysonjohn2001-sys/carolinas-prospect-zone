/* Pick-one sheets for drills and videos. */
import {CATN} from '../core/constants.js';
import {$,esc} from '../core/dom.js';
import {thumb} from '../core/links.js';
import {closeSheet,openSheet} from '../core/sheets.js';
import {list} from '../core/state.js';

export function pickFrom(title,items,render,search){return new Promise(res=>{let done=false;
 const sh=openSheet(title,`<div class="search"><input type="search" id="pq" placeholder="Search" aria-label="Search"></div><div id="pl"></div>`,{onClose:()=>{if(!done)res(null)}});
 const draw=q=>{q=q.toLowerCase();const r=items.filter(x=>!q||search(x).toLowerCase().includes(q));$('#pl',sh.body).innerHTML=r.length?r.map(x=>`<button class="card" data-pick="${esc(x.id)}">${render(x)}</button>`).join(''):'<div class="empty">Nothing here yet.</div>'};
 draw('');$('#pq',sh.body).addEventListener('input',e=>draw(e.target.value));
 sh.body.addEventListener('click',e=>{const b=e.target.closest('[data-pick]');if(b){done=true;closeSheet(sh);res(items.find(x=>x.id===b.dataset.pick))}});
})}
export const pickDrill=()=>pickFrom('Pick a drill',list('drills').sort((a,b)=>a.name.localeCompare(b.name)),d=>`<div class="tt">${esc(d.name)}</div><div class="meta">${esc([CATN[d.category],d.dose].filter(Boolean).join(' · '))}</div>`,d=>JSON.stringify([d.name,d.category,d.focus,d.goal]));
export const pickVideo=()=>pickFrom('Link a training video',list('videos').sort((a,b)=>(a.title||'').localeCompare(b.title||'')),v=>`<div class="vrow">${thumb(v)}<div><div class="tt">${esc(v.title||v.url)}</div><div class="meta">${esc(v.creator||'')}</div></div></div>`,v=>JSON.stringify([v.title,v.creator,v.tags,v.addresses]));
