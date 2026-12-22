/* CSV text building. */

export function csvCell(v){v=v==null?'':Array.isArray(v)?v.join('; '):String(v);return /[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}
export const toCSV=(head,rows)=>'﻿'+[head.map(h=>h[0]),...rows.map(r=>head.map(h=>csvCell(h[1](r))))].map(r=>r.map(csvCell).join(',')).join('\r\n');
