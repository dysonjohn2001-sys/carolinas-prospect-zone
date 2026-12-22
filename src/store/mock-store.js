/*
 * Mock store: the same interface the screens use against a real backend, held
 * in memory and, when a storage object is given, kept there as JSON.
 *
 *   store.collection(path).doc(id).set(data)   -> Promise, resolves once stored
 *   store.collection(path).doc(id).delete()    -> Promise
 *   store.collection(path).onSnapshot(cb)      -> unsubscribe function
 *
 * It runs the tests and the demo. tests/contract/store-contract.js states the
 * behavior any replacement must match.
 */
export function createMockStore({ storage = null, key = 'cpz-demo-db', delay = 0 } = {}) {
  let data = {};
  let created = false;
  let fail = false;
  const subs = new Map();

  if (storage) {
    try {
      const raw = storage.getItem(key);
      if (raw != null) {
        created = true;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed;
      }
    } catch {
      data = {};
    }
  }

  const copy = (v) => JSON.parse(JSON.stringify(v));

  const persist = () => {
    created = true;
    if (!storage) return;
    try {
      storage.setItem(key, JSON.stringify(data));
    } catch {
      /* Storage full or blocked: the data still lives in memory for this visit. */
    }
  };

  const snapshot = (path) => ({
    docs: Object.entries(data[path] || {}).map(([id, d]) => ({ id, exists: true, data: () => copy(d) })),
    metadata: { fromCache: false },
  });

  const emit = (path) => {
    for (const cb of [...(subs.get(path) || [])]) {
      queueMicrotask(() => {
        if (subs.get(path)?.has(cb)) cb(snapshot(path));
      });
    }
  };

  const write = (path, id, value) => {
    const next = value === null ? null : copy(value);
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        if (fail) {
          reject(Object.assign(new Error('test outage'), { code: 'unavailable' }));
          return;
        }
        const coll = data[path] || (data[path] = {});
        if (next === null) delete coll[id];
        else coll[id] = next;
        persist();
        emit(path);
        resolve();
      }, delay);
    });
  };

  return {
    collection: (path) => ({
      doc: (id) => ({
        set: (value) => write(path, String(id), value),
        delete: () => write(path, String(id), null),
      }),
      onSnapshot(cb) {
        if (!subs.has(path)) subs.set(path, new Set());
        subs.get(path).add(cb);
        emit(path);
        return () => subs.get(path)?.delete(cb);
      },
    }),

    /* True once anything has been written, in this visit or an earlier one. */
    wasCreated: () => created,
    isEmpty: () => Object.values(data).every((coll) => !Object.keys(coll).length),

    /* Replace everything, for first-visit example data. */
    load(all) {
      data = copy(all);
      persist();
      for (const path of new Set([...Object.keys(data), ...subs.keys()])) emit(path);
    },

    /* Test hook: make every write fail until turned off. */
    failWrites(on) {
      fail = !!on;
    },
  };
}
