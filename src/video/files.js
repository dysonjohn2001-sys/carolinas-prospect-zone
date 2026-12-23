/* Addresses of stored clip files, and which of a clip's files to show. */
import {assets} from '../store/services.js';

export const isVid=j=>j&&j.assetId&&!/^image\//.test(j.contentType||'');
/* A clip may have a small copy (playId), the file as picked (assetId) and a poster. The small copy plays by default. */
export const fileIds=j=>j?[j.playId,j.assetId,j.posterId].filter(Boolean):[];
const first=ids=>{if(!assets)return '';for(const id of ids){const u=id&&assets.url(id);if(u)return u}return ''};
export const blobUrl=(j,original=false)=>j?first(original?[j.assetId,j.playId]:[j.playId,j.assetId]):'';
export const posterUrl=j=>(j&&j.posterId&&assets&&assets.url(j.posterId))||'';
/* Whether the full-size file is still stored. In demo mode a clip has one file and it is always there. */
export const hasOriginal=j=>!!(j&&j.assetId&&assets&&!(assets.missing&&assets.missing(j.assetId)));
/* Fetch the addresses a screen is about to show. In demo mode they are already known. */
export async function warm(...clips){if(!assets||!assets.fresh)return;await Promise.allSettled(clips.flatMap(fileIds).map(id=>assets.fresh(id)))}
