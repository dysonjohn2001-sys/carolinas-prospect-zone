/* The services the screens depend on. main.js fills them in at start-up; Sprint 1 swaps the real ones in here. */

export const P=c=>'lab/demo/'+c;
export let db=null,assets=null,dl=null,reviewer=null;
export function setServices(s){db=s.db||null;assets=s.assets||null;dl=s.dl||null;reviewer=s.reviewer||null}
