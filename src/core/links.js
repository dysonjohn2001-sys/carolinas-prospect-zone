/* Video link parsing, duplicate keys and timestamps. */
import {esc} from './dom.js';
import {list} from './state.js';

export function parseUrl(raw){
 const s=(raw||'').trim();let u;try{u=new URL(s)}catch{return null}
 if(!/^https?:$/.test(u.protocol))return null;
 const host=u.hostname.replace(/^www\.|^m\./,'').toLowerCase();
 let platform='other',vid=null;
 if(/(^|\.)youtube\.com$|^youtu\.be$/.test(host)){platform='youtube';
  if(host==='youtu.be')vid=u.pathname.slice(1).split('/')[0];
  else vid=u.searchParams.get('v')||(u.pathname.match(/\/(shorts|embed|live|v)\/([^/?]+)/)||[])[2];}
 else if(/vimeo\.com$/.test(host)){platform='vimeo';vid=(u.pathname.match(/\/(\d+)/)||[])[1]}
 else if(/instagram\.com$/.test(host))platform='instagram';
 else if(/tiktok\.com$/.test(host))platform='tiktok';
 else if(/facebook\.com$|fb\.watch$/.test(host))platform='facebook';
 else if(/^(x|twitter)\.com$/.test(host))platform='x';
 else if(/hudl\.com$/.test(host))platform='hudl';
 else if(/kajabi\.com$|teachable\.com$|thinkific\.com$|podia\.com$/.test(host))platform='course';
 const t=u.searchParams.get('t')||u.searchParams.get('start')||(u.hash.match(/t=([\dhms]+)/)||[])[1];
 let start=null;if(t){const m=String(t).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);if(m)start=(+m[1]||0)*3600+(+m[2]||0)*60+(+m[3]||0)}
 const drop=['t','start','si','feature','utm_source','utm_medium','utm_campaign','utm_content','pp','ab_channel'];
 const q=[...u.searchParams.entries()].filter(([k])=>!drop.includes(k)).sort().map(([k,v])=>k+'='+v).join('&');
 const key=vid?platform+':'+vid:host+u.pathname.replace(/\/+$/,'').toLowerCase()+(q?'?'+q:'');
 return {url:u.href,host,platform,vid,start,key};
}
export const PLAT={youtube:['yt','YouTube'],vimeo:['vimeo','Vimeo'],instagram:['ig','Instagram'],tiktok:['tt','TikTok'],facebook:['','Facebook'],x:['tt','X'],hudl:['','Hudl'],course:['','Course'],other:['','Link']};
export const thumb=v=>{const p=PLAT[v.platform]||PLAT.other;return `<div class="vthumb ${p[0]}" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg><span style="position:absolute;bottom:5px;left:0;right:0">${esc(p[1])}</span></div>`};
const secs=t=>{const p=t.split(':').map(Number);return p.reduce((a,b)=>a*60+b,0)};
export const fmtSecs=s=>{s=Math.round(s);const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(x).padStart(2,'0')};
export function stampLink(v,s){if(v.platform==='youtube'&&v.vid)return `https://www.youtube.com/watch?v=${encodeURIComponent(v.vid)}&t=${s}s`;if(v.platform==='vimeo'&&v.vid)return `https://vimeo.com/${encodeURIComponent(v.vid)}#t=${s}s`;return null}
export function parseStamps(txt){return (txt||'').split('\n').map(l=>{const m=l.match(/^\s*(\d{1,2}(?::\d{2}){1,2})\s*[-–—:]?\s*(.*)$/);return m?{s:secs(m[1]),label:m[2],raw:l}:(l.trim()?{s:null,label:l.trim()}:null)}).filter(Boolean)}
export function dupOf(key,exceptId){return list('videos').find(v=>v.key===key&&v.id!==exceptId&&key)}
