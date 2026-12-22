/* Toast messages and store error wording. */
import {$} from './dom.js';

let tT;
export function toast(msg,kind=''){const t=$('#toast');t.textContent=msg;t.className=kind;t.style.display='block';clearTimeout(tT);tT=setTimeout(()=>t.style.display='none',kind?5200:2600)}
export function errMsg(e){const c=e&&e.code;if(c==='quota_exceeded')return 'storage is full — delete some old entries';if(c==='resource_exhausted')return 'too many saves at once — try again in a moment';if(c==='invalid_argument')return 'this account can\'t write here (only the owner can save)';if(c==='revoked'||c==='not_granted')return 'storage access ended — reopen the app';return (e&&e.message)||'connection problem'}
