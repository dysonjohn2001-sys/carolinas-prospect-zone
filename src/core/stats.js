/* Derived totals: reps, range stats, weeks-on-plan streak. */
import {isDone} from './constants.js';
import {addDays,todayStr,wkStart} from './dates.js';
import {list,settings} from './state.js';

export function rangeStats(a,b){
 const ws=list('workouts').filter(w=>w.date>=a&&w.date<=b);
 const done=ws.filter(isDone);
 const reps=done.reduce((s,w)=>s+repsOf(w),0);
 return {all:ws,done,planned:ws.filter(w=>w.status==='planned'),skipped:ws.filter(w=>w.status==='skipped'),sessions:done.length,min:done.reduce((s,w)=>s+(+w.duration||0),0),reps,pitches:done.reduce((s,w)=>s+(+w.pitchCount||0),0),throws:done.reduce((s,w)=>s+(+w.throwCount||0),0)};
}
export function repsOf(w){return (w.items||[]).reduce((s,i)=>s+((+i.sets||1)*(+i.reps||0)),0)+(+w.extraReps||0)}
export function planStreak(){
 const tgt=settings().weeklyTarget||3;let ws=addDays(wkStart(todayStr()),-7),n=0;
 for(let k=0;k<104;k++){const st=rangeStats(ws,addDays(ws,6));if(st.sessions>=tgt){n++;ws=addDays(ws,-7)}else break}
 const cur=rangeStats(wkStart(todayStr()),addDays(wkStart(todayStr()),6)).sessions>=tgt;
 return n+(cur?1:0);
}
