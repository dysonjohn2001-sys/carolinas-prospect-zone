/* The services the screens depend on. main.js fills them in at start-up; Sprint 1 swaps the real ones in here. */

/* Where the collections live: 'lab/demo/' in demo mode, the signed-in player's address in team mode. */
let scope='lab/demo/';
export const P=c=>scope+c;
export function setScope(s){scope=s}
export let db=null,assets=null,dl=null,reviewer=null;
export function setServices(s){db=s.db||null;assets=s.assets||null;dl=s.dl||null;reviewer=s.reviewer||null}
