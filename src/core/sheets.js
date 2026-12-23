/* Bottom sheets and the confirm dialog. */
import {ICONS} from '../ui/parts.js';
import {$,esc} from './dom.js';

export const sheets=[];
export function openSheet(title,html,o={}){
 const wrap=document.createElement('div');wrap.className='scrim';
 wrap.innerHTML=`<div class="sheet${o.full?' full':''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="shead"><h2>${esc(title)}</h2><button class="x" data-act="close" aria-label="Close">${ICONS.close}</button></div><div class="sb">${html}</div></div>`;
 wrap.addEventListener('click',e=>{if(e.target===wrap&&!o.sticky)closeSheet(sh)});
 $('#sheets').appendChild(wrap);document.body.style.overflow='hidden';
 const sh={el:wrap,body:$('.sb',wrap),refresh:o.refresh,onClose:o.onClose};
 sheets.push(sh);
 if(o.mount)o.mount(sh);
 setTimeout(()=>{const f=$('input:not([type=hidden]),textarea',sh.body);if(f&&o.focus)f.focus()},50);
 return sh;
}
export function closeSheet(sh){sh=sh||sheets[sheets.length-1];if(!sh)return;const i=sheets.indexOf(sh);if(i>=0)sheets.splice(i,1);sh.el.remove();if(sh.onClose)sh.onClose();if(!sheets.length)document.body.style.overflow=''}
export const topSheet=()=>sheets[sheets.length-1];
export function ask(msg,ok='Delete',danger=true,title='Are you sure?'){return new Promise(res=>{let done=false;const sh=openSheet(title,`<p>${esc(msg)}</p><div class="grid2"><button class="btn w" data-act="close">Cancel</button><button class="btn w ${danger?'danger':'p'}" id="okb">${esc(ok)}</button></div>`,{onClose:()=>{if(!done)res(false)}});$('#okb',sh.body).onclick=()=>{done=true;closeSheet(sh);res(true)}})}
export function closeAll(){while(sheets.length)closeSheet()}
