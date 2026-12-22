import { describe, expect, it } from 'vitest';

/*
 * The behavior every store must have. The screens call nothing else.
 * Sprint 1 runs this same suite against the real adapter.
 *
 *   store.collection(path).doc(id).set(data)   -> Promise, resolves once stored
 *   store.collection(path).doc(id).delete()    -> Promise
 *   store.collection(path).onSnapshot(cb, err) -> unsubscribe function
 *     cb({ docs: [{ id, exists, data() }], metadata: { fromCache } })
 */
export function storeContract(name, makeStore) {
  const next = (store, path) =>
    new Promise((resolve) => {
      let first = true;
      const off = store.collection(path).onSnapshot((snap) => {
        if (first) {
          first = false;
          return;
        }
        off();
        resolve(snap);
      });
    });

  const current = (store, path) =>
    new Promise((resolve) => {
      const off = store.collection(path).onSnapshot((snap) => {
        queueMicrotask(() => off());
        resolve(snap);
      });
    });

  const rows = (snap) => Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));

  describe(`store contract: ${name}`, () => {
    it('delivers an empty first snapshot that is not from cache', async () => {
      const snap = await current(await makeStore(), 't/a');
      expect(snap.docs).toEqual([]);
      expect(snap.metadata.fromCache).toBe(false);
    });

    it('stores a document and reports it to listeners', async () => {
      const store = await makeStore();
      const seen = next(store, 't/a');
      await store.collection('t/a').doc('one').set({ title: 'First', n: 1 });
      const snap = await seen;
      expect(snap.docs).toHaveLength(1);
      expect(snap.docs[0].id).toBe('one');
      expect(snap.docs[0].exists).toBe(true);
      expect(snap.docs[0].data()).toEqual({ title: 'First', n: 1 });
    });

    it('has the data in place by the time set() resolves', async () => {
      const store = await makeStore();
      await store.collection('t/a').doc('one').set({ v: 1 });
      expect(rows(await current(store, 't/a'))).toEqual({ one: { v: 1 } });
    });

    it('replaces a document on a second set with the same id', async () => {
      const store = await makeStore();
      await store.collection('t/a').doc('one').set({ v: 1, old: true });
      await store.collection('t/a').doc('one').set({ v: 2 });
      expect(rows(await current(store, 't/a'))).toEqual({ one: { v: 2 } });
    });

    it('deletes a document, and deleting a missing one is not an error', async () => {
      const store = await makeStore();
      await store.collection('t/a').doc('one').set({ v: 1 });
      await store.collection('t/a').doc('one').delete();
      await store.collection('t/a').doc('never-existed').delete();
      expect(rows(await current(store, 't/a'))).toEqual({});
    });

    it('keeps collections apart', async () => {
      const store = await makeStore();
      await store.collection('t/a').doc('one').set({ v: 'a' });
      await store.collection('t/b').doc('one').set({ v: 'b' });
      expect(rows(await current(store, 't/a'))).toEqual({ one: { v: 'a' } });
      expect(rows(await current(store, 't/b'))).toEqual({ one: { v: 'b' } });
    });

    it('hands out copies, so changing a result does not change the store', async () => {
      const store = await makeStore();
      const doc = { tags: ['a'] };
      await store.collection('t/a').doc('one').set(doc);
      doc.tags.push('changed after save');
      const first = rows(await current(store, 't/a'));
      first.one.tags.push('changed after read');
      expect(rows(await current(store, 't/a'))).toEqual({ one: { tags: ['a'] } });
    });

    it('stops calling a listener after it unsubscribes', async () => {
      const store = await makeStore();
      let calls = 0;
      const off = store.collection('t/a').onSnapshot(() => calls++);
      await current(store, 't/a');
      off();
      const before = calls;
      await store.collection('t/a').doc('one').set({ v: 1 });
      await current(store, 't/a');
      expect(calls).toBe(before);
    });
  });
}
