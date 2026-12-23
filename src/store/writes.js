/* Saving. "Saved" is shown only after the store confirms; failures stay queued and retry with the same id. */
import {S} from '../core/state.js';
import {errMsg,toast} from '../core/toast.js';
import {pend,savePend} from './pending.js';
import {P,db} from './services.js';
import {updSync} from './sync.js';
import {schedule} from '../views/render.js';

function writeRaw(coll,id,data){return data===null?db.collection(P(coll)).doc(id).delete():db.collection(P(coll)).doc(id).set(data)}
export async function save(coll,id,data,msg='Saved'){
 if(!db){toast('Not saved yet. Storage isn\'t connected.','err');return false}
 pend[id]={coll,data,state:'saving',at:Date.now()};savePend();updSync();
 const p=writeRaw(coll,id,data).then(()=>{delete pend[id];savePend();updSync();return true});
 let r;
 try{r=await Promise.race([p,new Promise(res=>setTimeout(()=>res('slow'),12000))])}
 catch(e){pend[id].state='failed';pend[id].err=errMsg(e);savePend();updSync();toast('Not saved yet: '+errMsg(e)+'. Tap the status badge to retry.','err');return false}
 if(r==='slow'){
  toast('Not confirmed yet — no connection? It\'s marked pending and will keep trying.','warn');
  p.then(()=>toast((msg||'Saved')+' (confirmed)')).catch(e=>{if(pend[id]){pend[id].state='failed';pend[id].err=errMsg(e);savePend();updSync()}toast('A pending save failed. Tap the status badge to retry.','err')});
  return 'pending';
 }
 if(msg)toast(msg);return true;
}
export async function remove(coll,id,msg='Deleted'){return save(coll,id,null,msg)}
export async function retryPend(){
 for(const [id,p] of Object.entries(pend)){
  if(p.state==='saving'&&Date.now()-p.at<15000)continue;
  const cur=S[p.coll]&&S[p.coll].get(id);
  if(p.data&&cur&&(cur.updatedAt||'')>(p.data.updatedAt||'')){delete pend[id];continue}
  p.state='saving';p.at=Date.now();savePend();updSync();
  try{await writeRaw(p.coll,id,p.data);delete pend[id]}catch(e){p.state='failed';p.err=errMsg(e)}
  savePend();updSync();
 }
 schedule();
}
