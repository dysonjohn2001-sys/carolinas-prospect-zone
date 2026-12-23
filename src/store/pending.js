/* Pending-write queue, kept in localStorage so an unconfirmed save survives a reload. */
import {ls} from '../core/util.js';

let key='cpz-pend';
export const pend=ls.get(key,{});
export const savePend=()=>ls.set(key,pend);
/* Each signed-in player gets a queue of their own, so one account's unsent saves can never be sent as another's. */
export function scopePend(k){key=k;for(const id of Object.keys(pend))delete pend[id];Object.assign(pend,ls.get(key,{}))}
