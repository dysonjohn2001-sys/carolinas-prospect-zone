/* Form building blocks: chips, ratings, linked-video fields, key/value rows. */
import {R5} from './constants.js';
import {$,$$,esc} from './dom.js';
import {S} from './state.js';
import {num} from './util.js';

export const chips=(name,opts,sel=[],multi=false,clear=false)=>`<div class="chips" data-chips="${name}"${multi?' data-multi="1"':''}${clear?' data-clear="1"':''}>${opts.map(([v,l])=>`<button type="button" class="chip" data-v="${esc(v)}" aria-pressed="${sel.map(String).includes(String(v))}">${esc(l)}</button>`).join('')}</div>`;
export const getChips=(root,name)=>$$(`[data-chips="${name}"] .chip[aria-pressed=true]`,root).map(b=>b.dataset.v);
export const getChip=(root,name)=>getChips(root,name)[0]||'';
export const val=(root,name)=>{const e=$(`[name="${name}"]`,root);return e?e.value.trim():''};
export const ratings=(w)=>`<div class="fl">How did it go? <span class="hint">optional · tap again to clear</span></div>
 <div class="small muted">Effort</div>${chips('effort',R5,[w.effort],false,true)}
 <div class="small muted" style="margin-top:8px">Confidence</div>${chips('confidence',R5,[w.confidence],false,true)}
 <div class="small muted" style="margin-top:8px">Fun</div>${chips('enjoyment',R5,[w.enjoyment],false,true)}`;
export const readRatings=f=>({effort:num(getChip(f,'effort')),confidence:num(getChip(f,'confidence')),enjoyment:num(getChip(f,'enjoyment'))});
export const vidTitle=id=>{const v=S.videos.get(id);return v?(v.title||v.url):'(removed video)'};
export const linkField=(ids=[],name='videoIds')=>`<div data-field="${name}">${ids.filter(id=>S.videos.has(id)).map(id=>`<span class="lchip" data-vid="${esc(id)}">${esc(vidTitle(id))}<button type="button" data-act="unlink" aria-label="Remove">×</button></span>`).join('')}<div><button type="button" class="btn sm" data-act="linkvid" data-field="${name}">+ Link a training video</button></div></div>`;
export const readLinks=(f,name='videoIds')=>$$(`[data-field="${name}"] [data-vid]`,f).map(e=>e.dataset.vid);
export const kv=(k,v)=>v||v===0?`<div class="kv"><b>${esc(k)}</b><div>${esc(v)}</div></div>`:'';
