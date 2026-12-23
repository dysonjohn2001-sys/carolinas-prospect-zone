/* In-memory app state: one Map per collection plus view state. Redrawn on every data snapshot. */
import {ls} from './util.js';

export const S={workouts:new Map(),drills:new Map(),videos:new Map(),goals:new Map(),journal:new Map(),meta:new Map(),loaded:{},fresh:{},err:null,slow:false,
 mode:ls.get('cpz-mode','parent'),tab:'home',wk:null,wseg:'week',hq:'',dq:'',dcat:'all',vq:'',vf:'all',vcat:'all',pseg:'week',pref:null,jcat:'all',jsel:[],jorig:null,filesTick:0};
export const settings=()=>S.meta.get('settings')||{weeklyTarget:3};
export const list=c=>[...S[c].values()];
export const byDate=(a,b)=>(a.date||'').localeCompare(b.date||'')||(a.createdAt||'').localeCompare(b.createdAt||'');
