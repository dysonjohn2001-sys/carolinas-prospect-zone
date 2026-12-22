/* Date math. Days are plain YYYY-MM-DD strings in Eastern Time; weeks start on Monday. */

export const TZ='America/New_York';
export const todayStr=()=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const addDays=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
export const dow=d=>new Date(d+'T12:00:00Z').getUTCDay();
export const wkStart=d=>addDays(d,-((dow(d)+6)%7));
export const monStart=d=>d.slice(0,8)+'01';
export const monEnd=d=>{const x=new Date(d.slice(0,8)+'01T12:00:00Z');x.setUTCMonth(x.getUTCMonth()+1);x.setUTCDate(0);return x.toISOString().slice(0,10)};
export const fmtD=(d,o={weekday:'short',month:'short',day:'numeric'})=>d?new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',...o}):'';
export const nowISO=()=>new Date().toISOString();
