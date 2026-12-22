/* Ids, number parsing and a localStorage wrapper that never throws. */

export const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,9);
export const num=v=>{const n=parseFloat(v);return isFinite(n)?n:null};
export const ls={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
