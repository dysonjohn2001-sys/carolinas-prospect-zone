/* Addresses of stored clip files. */
import {assets} from '../store/services.js';

export const isVid=j=>j&&j.assetId&&!/^image\//.test(j.contentType||'');
export const blobUrl=j=>(assets&&j&&j.assetId&&assets.url(j.assetId))||'';
