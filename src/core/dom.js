/* DOM lookups and output escaping. Every value shown on screen goes through esc(); links go through safeHref(). */

export const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const safeHref=u=>/^https:\/\//i.test(u||'')?esc(u):null;
