/* Workout and video-library exports. */
import {CATN,VSTN} from './constants.js';
import {toCSV} from './csv.js';
import {$,esc} from './dom.js';
import {vidTitle} from './forms.js';
import {openSheet} from './sheets.js';
import {byDate,list} from './state.js';
import {repsOf} from './stats.js';
import {toast} from './toast.js';
import {dl} from '../store/services.js';

export function workoutsCSV(){return toCSV([['date',w=>w.date],['title',w=>w.title],['status',w=>w.status],['categories',w=>(w.cats||[]).map(c=>CATN[c]||c)],['duration_min',w=>w.duration],['drills',w=>(w.items||[]).map(i=>i.name+(i.sets||i.reps?` (${i.sets||1}x${i.reps||''})`:'')+(i.done?' done':''))],['total_drill_reps',repsOf],['pitch_count',w=>w.pitchCount],['other_throws',w=>w.throwCount],['equipment',w=>w.equip],['coaching_cues',w=>w.cues],['notes',w=>w.notes],['what_went_well',w=>w.reflection],['effort',w=>w.effort],['confidence',w=>w.confidence],['enjoyment',w=>w.enjoyment],['linked_videos',w=>(w.videoIds||[]).map(vidTitle)],['created_at',w=>w.createdAt],['updated_at',w=>w.updatedAt]],list('workouts').sort(byDate))}
export function videosCSV(){return toCSV([['title',v=>v.title],['creator',v=>v.creator],['url',v=>v.url],['platform',v=>v.platform],['category',v=>CATN[v.category]],['tags',v=>v.tags],['addresses',v=>v.addresses],['why_recommended',v=>v.why],['coaching_cues',v=>v.cues],['timestamps',v=>v.stamps],['notes',v=>v.notes],['recommended_by',v=>v.recommendedBy],['date_added',v=>v.dateAdded],['status',v=>VSTN[v.status]||v.status],['unavailable',v=>v.unavailable?'yes':''],['previous_urls',v=>(v.oldUrls||[]).map(o=>o.url)],['linked_drills',v=>list('drills').filter(d=>(d.videoIds||[]).includes(v.id)).map(d=>d.name)]],list('videos').sort((a,b)=>(a.dateAdded||'').localeCompare(b.dateAdded||'')))}
export async function exportFile(name,data){
 if(dl){try{await dl.save({filename:name,data});toast('Exported '+name+' ✓');return}catch(e){if(e&&e.code==='declined'){toast('Export cancelled.','warn');return}}}
 const sh=openSheet('Copy your export',`<p class="small muted">Saving files isn't available in this view. Copy the text below and paste it into a file named <b>${esc(name)}</b>.</p><textarea readonly style="min-height:240px;font-size:13px">${esc(data)}</textarea><button class="btn p big" data-cp="1" style="margin-top:10px">Copy</button>`);
 $('[data-cp]',sh.body).onclick=async()=>{try{await navigator.clipboard.writeText(data);toast('Copied ✓')}catch{$('textarea',sh.body).select();toast('Select all and copy.','warn')}};
}
