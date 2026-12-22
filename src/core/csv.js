/* CSV text building. */

export function csvCell(v){v=v==null?'':Array.isArray(v)?v.join('; '):String(v);return /[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}
/* Each value is quoted exactly once. (The pre-split page quoted twice, which wrapped any note holding a comma or a quote in extra quote marks.) */
export const toCSV=(head,rows)=>'\uFEFF'+[head.map(h=>h[0]),...rows.map(r=>head.map(h=>h[1](r)))].map(r=>r.map(csvCell).join(',')).join('\r\n');
