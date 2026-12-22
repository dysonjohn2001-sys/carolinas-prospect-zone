/*
 * Demo file storage: clips are kept in this browser's IndexedDB and played back
 * through object URLs. Same shape as the real file service:
 *
 *   upload(blob, { type }) -> { id, contentType, sizeBytes }
 *   delete(id)
 *   url(id)                -> address for <video src> / <img src>, or ''
 *
 * Sprint 3 replaces this with private cloud storage and signed links.
 */
import { uid } from '../core/util.js';
import { STORE_MAX } from '../video/shrink.js';

const DB_NAME = 'cpz-demo-files';
const TABLE = 'files';

const done = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

async function openDb() {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(TABLE, { keyPath: 'id' });
  return done(req);
}

export async function createDemoFiles() {
  const urls = new Map();
  let idb = null;
  try {
    idb = await openDb();
    const rows = await done(idb.transaction(TABLE).objectStore(TABLE).getAll());
    for (const row of rows) urls.set(row.id, URL.createObjectURL(row.blob));
  } catch {
    /* No IndexedDB (private window, blocked storage): clips last for this visit only. */
    idb = null;
  }

  const table = (mode) => idb.transaction(TABLE, mode).objectStore(TABLE);

  return {
    async upload(blob, opts) {
      if (blob.size > STORE_MAX) throw Object.assign(new Error('File is over the stored-file limit'), { code: 'too_large' });
      const type = (opts && opts.type) || blob.type || 'application/octet-stream';
      const stored = blob.type === type ? blob : new Blob([blob], { type });
      const id = 'f' + uid();
      if (idb) await done(table('readwrite').put({ id, blob: stored }));
      urls.set(id, URL.createObjectURL(stored));
      return { id, contentType: type, sizeBytes: stored.size };
    },

    async delete(id) {
      if (idb) await done(table('readwrite').delete(id));
      const url = urls.get(id);
      if (url) URL.revokeObjectURL(url);
      urls.delete(id);
    },

    url: (id) => urls.get(id) || '',
  };
}
