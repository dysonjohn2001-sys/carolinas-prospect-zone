/* Type-checks and length-caps a review before it is stored or shown. */
import {CATN} from '../core/constants.js';
import {num} from '../core/util.js';

const S_=(v,n=600)=>typeof v==='string'?v.slice(0,n):'';
export function cleanResult(r){r=r&&typeof r==='object'?r:{};const arr=(x,n)=>Array.isArray(x)?x.slice(0,n):[];
 return {summary:S_(r.summary,800),confidence:['low','medium','high'].includes(r.confidence)?r.confidence:'low',viewNote:S_(r.viewNote,400),strengths:arr(r.strengths,5).map(x=>S_(x,200)).filter(Boolean),
  findings:arr(r.findings,4).map(f=>({title:S_(f&&f.title,120),evidence:S_(f&&f.evidence,300),why:S_(f&&f.why,300),priority:num(f&&f.priority)||2})).filter(f=>f.title),
  mainFix:S_(r.mainFix,300),drills:arr(r.drills,4).map(d=>({name:S_(d&&d.name,80),existingDrill:d&&typeof d.existingDrill==='string'?d.existingDrill.slice(0,80):null,category:CATN[d&&d.category]?d.category:'hitting',how:S_(d&&d.how,600),kid:S_(d&&d.kid,300),cues:S_(d&&d.cues,200),sets:num(d&&d.sets),reps:num(d&&d.reps),mistakes:S_(d&&d.mistakes,300)})).filter(d=>d.name),
  cues:arr(r.cues,6).map(x=>S_(x,80)).filter(Boolean),tellPlayer:S_(r.tellPlayer,400),nextVideo:S_(r.nextVideo,400)}}
