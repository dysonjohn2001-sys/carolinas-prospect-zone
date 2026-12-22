/* Pending-write queue, kept in localStorage so an unconfirmed save survives a reload. */
import {ls} from '../core/util.js';

export const pend=ls.get('cpz-pend',{});
export const savePend=()=>ls.set('cpz-pend',pend);
