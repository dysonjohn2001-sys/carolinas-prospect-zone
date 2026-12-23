import { describe, expect, it, vi } from 'vitest';
import { createApiStore } from '../../src/store/api-store.js';
import { createLastSeen } from '../../src/store/last-seen.js';

/* A stand-in for localStorage. */
function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, m };
}
const offline = () => Promise.reject(new TypeError('Failed to fetch'));
const answer = (docs) => Promise.resolve({ docs });
const next = (store, path) => new Promise((resolve, reject) => store.collection(path).onSnapshot(resolve, reject));
const PATH = 'v1/teams/t1/players/p1/docs/drills';
const DOC = { id: 'd1', data: { name: 'Tee work' }, updatedAt: '2026-01-01T00:00:00.000Z' };

describe('the last answer for each collection', () => {
  it('is kept after a load and shown, marked as from cache, when there is no connection', async () => {
    const storage = memory();
    const online = createApiStore({ request: () => answer([DOC]), cache: createLastSeen(storage, 't1:p1') });
    const first = await next(online, PATH);
    expect(first.metadata.fromCache).toBe(false);

    const wentOffline = vi.fn();
    const store = createApiStore({ request: offline, cache: createLastSeen(storage, 't1:p1'), onOffline: wentOffline, retryMs: 5 });
    const snap = await next(store, PATH);
    expect(snap.metadata.fromCache).toBe(true);
    expect(snap.docs.map((d) => [d.id, d.data()])).toEqual([['d1', { name: 'Tee work' }]]);
    expect(wentOffline).toHaveBeenCalledWith(true);
  });

  it('gives way to the server as soon as the connection is back', async () => {
    const storage = memory();
    await next(createApiStore({ request: () => answer([DOC]), cache: createLastSeen(storage, 't1:p1') }), PATH);
    let up = false;
    const status = vi.fn();
    const request = () => (up ? answer([{ ...DOC, data: { name: 'Tee work, edited' }, updatedAt: '2026-01-02T00:00:00.000Z' }]) : offline());
    const store = createApiStore({ request, cache: createLastSeen(storage, 't1:p1'), onOffline: status, retryMs: 5 });
    const seen = [];
    store.collection(PATH).onSnapshot((s) => seen.push([s.metadata.fromCache, s.docs[0].data().name]));
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    up = true;
    await vi.waitFor(() => expect(seen).toHaveLength(2));
    expect(seen).toEqual([[true, 'Tee work'], [false, 'Tee work, edited']]);
    expect(status).toHaveBeenLastCalledWith(false);
  });

  it('follows saves and deletes, so the copy is never older than what the server confirmed', async () => {
    const storage = memory();
    const calls = [];
    const request = (method) => {
      calls.push(method);
      return method === 'GET' ? answer([DOC]) : Promise.resolve({ ok: true, updatedAt: '2026-01-03T00:00:00.000Z' });
    };
    const store = createApiStore({ request, cache: createLastSeen(storage, 't1:p1') });
    await next(store, PATH);
    await store.collection(PATH).doc('d2').set({ name: 'Front toss' });
    await store.collection(PATH).doc('d1').delete();
    const snap = await next(createApiStore({ request: offline, cache: createLastSeen(storage, 't1:p1'), retryMs: 5 }), PATH);
    expect(snap.docs.map((d) => d.id)).toEqual(['d2']);
  });

  it('with no copy and no connection, a listener waits instead of seeing an empty list', async () => {
    const store = createApiStore({ request: offline, cache: createLastSeen(memory(), 't1:p1'), retryMs: 5 });
    const cb = vi.fn();
    store.collection(PATH).onSnapshot(cb);
    await new Promise((r) => setTimeout(r, 40));
    expect(cb).not.toHaveBeenCalled();
  });

  it("never shows one account's copy to another", async () => {
    const storage = memory();
    await next(createApiStore({ request: () => answer([DOC]), cache: createLastSeen(storage, 't1:p1') }), PATH);
    const other = createApiStore({ request: offline, cache: createLastSeen(storage, 't2:p9'), retryMs: 5 });
    const cb = vi.fn();
    other.collection('v1/teams/t2/players/p9/docs/drills').onSnapshot(cb);
    other.collection(PATH).onSnapshot(cb);
    await new Promise((r) => setTimeout(r, 40));
    expect(cb).not.toHaveBeenCalled();
  });

  it('is emptied on sign-out, for every account on this device', async () => {
    const storage = memory();
    storage.setItem('cpz-pend:t1:p1', '{}');
    await next(createApiStore({ request: () => answer([DOC]), cache: createLastSeen(storage, 't1:p1') }), PATH);
    await next(createApiStore({ request: () => answer([DOC]), cache: createLastSeen(storage, 't2:p9') }), PATH);
    createLastSeen(storage, 't1:p1').clearAll();
    expect([...storage.m.keys()]).toEqual(['cpz-pend:t1:p1']);
  });

  it('drops the copy of a player the account can no longer use, and keeps the rest', async () => {
    const storage = memory();
    await next(createApiStore({ request: () => answer([DOC]), cache: createLastSeen(storage, 't1:p1') }), PATH);
    await next(createApiStore({ request: () => answer([DOC]), cache: createLastSeen(storage, 't1:p2') }), 'v1/teams/t1/players/p2/docs/drills');
    createLastSeen(storage, ':').keepOnly(['t1:p2']);
    expect([...storage.m.keys()]).toEqual(['cpz-seen:t1:p2:v1/teams/t1/players/p2/docs/drills']);
  });

  it('carries on when storage is full or blocked', async () => {
    const storage = memory();
    storage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    const store = createApiStore({ request: () => answer([DOC]), cache: createLastSeen(storage, 't1:p1') });
    expect((await next(store, PATH)).docs).toHaveLength(1);
  });

  it('still works with no cache at all, as before', async () => {
    expect((await next(createApiStore({ request: () => answer([DOC]) }), PATH)).docs).toHaveLength(1);
  });
});
