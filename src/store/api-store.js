/*
 * The store the screens use when there is a backend. Same interface as the
 * mock store, sent to the Worker:
 *
 *   store.collection(path).doc(id).set(data)   -> Promise, resolves once the server has stored it
 *   store.collection(path).doc(id).delete()    -> Promise
 *   store.collection(path).onSnapshot(cb, err) -> unsubscribe function
 *   store.refresh()                            -> fetch every watched collection again
 *
 * With a `cache` (src/store/last-seen.js) the last answer for each collection
 * is kept on the device. A listener with no connection gets that copy, marked
 * `fromCache`, and the server's answer replaces it when the connection is back.
 * `onOffline(true|false)` says when the network failed or answered again.
 *
 * `request(method, path, body)` does the talking and rejects with an Error
 * that has a `status` when the server answered, and none when the network
 * failed. `resolve(path)` turns a collection path into the server's path.
 *
 * Reads and writes on one collection run one after another, so a listener
 * always hears about a save after its first snapshot, never before.
 * tests/contract/store-contract.js states the behavior; tests/api/store.test.js
 * runs it against the real Worker code.
 */
export function createApiStore({ request, resolve = (path) => path, onAuthLost = () => {}, onOffline = () => {}, cache = null, retryMs = 2000 } = {}) {
  const colls = new Map();
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function entry(path) {
    if (!colls.has(path)) colls.set(path, { subs: new Set(), docs: null, stamps: new Map(), fromCache: false, queue: Promise.resolve() });
    return colls.get(path);
  }

  /* One thing at a time per collection. A failure never blocks what follows. */
  function inTurn(e, job) {
    const run = e.queue.then(job, job);
    e.queue = run.catch(() => {});
    return run;
  }

  const snapshot = (e) => ({
    docs: [...e.docs].map(([id, d]) => ({ id, exists: true, data: () => copy(d) })),
    metadata: { fromCache: e.fromCache },
  });

  function tell(e, subs) {
    for (const sub of subs) {
      queueMicrotask(() => {
        if (e.subs.has(sub) && e.docs) sub.cb(snapshot(e));
      });
    }
  }

  const signature = (e) => JSON.stringify([...e.stamps].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

  /* Keep the device's copy in step with what the server has confirmed. */
  function remember(path, e) {
    if (cache && e.docs && !e.fromCache) cache.set(path, [...e.docs].map(([id, data]) => ({ id, data, updatedAt: e.stamps.get(id) })));
  }

  function fill(e, docs) {
    e.docs = new Map(docs.map((d) => [d.id, d.data]));
    e.stamps = new Map(docs.map((d) => [d.id, d.updatedAt]));
  }

  function refused(err) {
    if (err && err.status === 401) onAuthLost(err);
    return err;
  }

  /*
   * Fetch a collection. A refusal from the server is reported. Network trouble
   * is retried for a listener's first snapshot; a refresh just gives up, so it
   * never holds up a save, and the next refresh tries again.
   */
  async function load(path, sub) {
    const e = entry(path);
    let wait = retryMs;
    for (;;) {
      if (sub ? !e.subs.has(sub) : !e.subs.size) return;
      let res;
      try {
        res = await request('GET', resolve(path));
      } catch (err) {
        if (err && err.status) {
          refused(err);
          for (const s of sub ? [sub] : [...e.subs]) if (s.err) s.err(err);
          return;
        }
        onOffline(true);
        if (!sub) return;
        /* No connection: show the last answer this device saw, and keep trying. */
        if (!e.docs && cache) {
          const seen = cache.get(path);
          if (seen) {
            fill(e, seen);
            e.fromCache = true;
            tell(e, [sub]);
          }
        }
        await sleep(wait);
        wait = Math.min(wait * 2, 30000);
        continue;
      }
      onOffline(false);
      const before = e.docs && !e.fromCache ? signature(e) : null;
      const firstFor = e.fromCache ? null : sub;
      fill(e, res.docs);
      e.fromCache = false;
      remember(path, e);
      const changed = before !== signature(e);
      /* A new listener always gets its first snapshot; the others only hear about a change. */
      tell(e, changed ? e.subs : firstFor ? [firstFor] : []);
      return;
    }
  }

  function write(path, id, value) {
    const e = entry(path);
    const next = value === null ? null : copy(value);
    const target = resolve(path) + '/' + encodeURIComponent(id);
    return inTurn(e, async () => {
      let res;
      try {
        res = next === null ? await request('DELETE', target) : await request('PUT', target, { data: next });
      } catch (err) {
        if (err && !err.status) onOffline(true);
        if (err && !err.status && !err.code) err.code = 'unavailable';
        throw refused(err);
      }
      onOffline(false);
      if (e.docs && !e.fromCache) {
        if (next === null) {
          e.docs.delete(id);
          e.stamps.delete(id);
        } else {
          e.docs.set(id, next);
          e.stamps.set(id, res && res.updatedAt);
        }
        remember(path, e);
        tell(e, e.subs);
      }
    });
  }

  return {
    collection: (path) => ({
      doc: (id) => ({
        set: (value) => write(path, String(id), value),
        delete: () => write(path, String(id), null),
      }),
      onSnapshot(cb, err) {
        const e = entry(path);
        const sub = { cb, err };
        e.subs.add(sub);
        inTurn(e, () => load(path, sub));
        return () => e.subs.delete(sub);
      },
    }),

    /* Pick up changes made on other devices. Listeners hear only if something changed. */
    refresh() {
      return Promise.all([...colls].filter(([, e]) => e.subs.size).map(([path, e]) => inTurn(e, () => load(path, null))));
    },
  };
}
