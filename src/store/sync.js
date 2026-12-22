/* The sync badge in the header. */
import {COLLS} from '../core/constants.js';
import {$} from '../core/dom.js';
import {S} from '../core/state.js';
import {pend} from './pending.js';
import {db} from './services.js';

export function updSync(){
 const b=$('#sync');const n=Object.keys(pend).length;const failed=Object.values(pend).filter(p=>p.state==='failed').length;
 b.className='sync';
 if(!db){b.textContent=S.noDb?'Storage off':'Connecting…';if(S.noDb)b.className='sync err';return}
 if(S.err){b.textContent='Sync error';b.className='sync err';return}
 if(failed){b.textContent=failed+' not saved';b.className='sync err';return}
 if(n){b.textContent=n+' saving…';b.className='sync warn';return}
 if(S.slow){b.textContent='Offline?';b.className='sync warn';return}
 b.textContent=COLLS.every(c=>S.fresh[c])?'All saved':'Syncing…';
}
