import { describe, expect, it } from 'vitest';
import { createMockStore } from '../../src/store/mock-store.js';
import { storeContract } from '../contract/store-contract.js';

storeContract('mock store (memory)', () => createMockStore());

const fakeStorage = (initial = {}) => {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

const read = (store, path) =>
  new Promise((resolve) => {
    const off = store.collection(path).onSnapshot((snap) => {
      queueMicrotask(() => off());
      resolve(Object.fromEntries(snap.docs.map((d) => [d.id, d.data()])));
    });
  });

describe('mock store extras', () => {
  it('keeps data in the storage it is given, so a reload sees it', async () => {
    const storage = fakeStorage();
    const a = createMockStore({ storage, key: 'k' });
    await a.collection('t/a').doc('one').set({ v: 1 });
    const b = createMockStore({ storage, key: 'k' });
    expect(await read(b, 't/a')).toEqual({ one: { v: 1 } });
  });

  it('starts empty when the stored text is damaged', async () => {
    const store = createMockStore({ storage: fakeStorage({ k: '{not json' }), key: 'k' });
    expect(await read(store, 't/a')).toEqual({});
    expect(store.isEmpty()).toBe(true);
  });

  it('reports whether it has ever been written to', async () => {
    const storage = fakeStorage();
    expect(createMockStore({ storage, key: 'k' }).wasCreated()).toBe(false);
    const seeded = createMockStore({ storage: fakeStorage({ k: '{}' }), key: 'k' });
    expect(seeded.wasCreated()).toBe(true);
    expect(seeded.isEmpty()).toBe(true);
  });

  it('rejects writes while failing, stores nothing, then recovers', async () => {
    const store = createMockStore();
    store.failWrites(true);
    await expect(store.collection('t/a').doc('one').set({ v: 1 })).rejects.toThrow('test outage');
    expect(await read(store, 't/a')).toEqual({});
    store.failWrites(false);
    await store.collection('t/a').doc('one').set({ v: 1 });
    expect(await read(store, 't/a')).toEqual({ one: { v: 1 } });
  });

  it('still saves in memory when storage refuses the write', async () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    const store = createMockStore({ storage, key: 'k' });
    await store.collection('t/a').doc('one').set({ v: 1 });
    expect(await read(store, 't/a')).toEqual({ one: { v: 1 } });
  });
});
