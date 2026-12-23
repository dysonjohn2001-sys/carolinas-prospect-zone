import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiStore } from '../../src/store/api-store.js';
import { storeContract } from '../contract/store-contract.js';
import { API_ORIGIN, makeWorld, startApi } from './harness.js';

/*
 * The adapter the screens use, talking to the real Worker code. It must behave
 * exactly like the mock store: same contract suite, second implementation.
 */
let api, w, n = 0;

beforeAll(async () => {
  api = await startApi();
  w = await makeWorld(api);
});
afterAll(() => api?.dispose());

/* The transport the app uses, pointed at the local Worker. */
function transport(token) {
  return async (method, path, body) => {
    const res = await api.mf.dispatchFetch(API_ORIGIN + '/' + path, {
      method,
      headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    if (!res.ok) throw Object.assign(new Error(json?.error?.message || 'Request failed'), { status: res.status, code: json?.error?.code });
    return json;
  };
}

/* A fresh player for every store, so each contract test starts empty. */
async function freshPlayer() {
  const id = 'contract-' + ++n;
  await api.sql("insert into players (id, team_id, first_name, last_initial, created_at) values (?1, ?2, 'Test', 'T', '2026-01-01T00:00:00.000Z')", id, w.team);
  return id;
}

const COLL = { 't/a': 'workouts', 't/b': 'drills' };
const resolver = (player) => (path) => `v1/teams/${w.team}/players/${player}/docs/${COLL[path] || path}`;

storeContract('api adapter on the Worker', async () => createApiStore({ request: transport(w.owner), resolve: resolver(await freshPlayer()) }));

describe('api adapter: beyond the contract', () => {
  const first = (store, path) =>
    new Promise((resolve, reject) => {
      const off = store.collection(path).onSnapshot((snap) => {
        queueMicrotask(() => off());
        resolve(snap);
      }, reject);
    });

  it('shows a change made on another device after refresh()', async () => {
    const player = await freshPlayer();
    const mine = createApiStore({ request: transport(w.owner), resolve: resolver(player) });
    const theirs = createApiStore({ request: transport(w.coach), resolve: resolver(player) });
    const seen = [];
    const off = mine.collection('t/a').onSnapshot((snap) => seen.push(snap.docs.map((d) => d.id)));
    await first(mine, 't/a');
    await theirs.collection('t/a').doc('from-coach').set({ v: 1 });
    await mine.refresh();
    await new Promise((r) => setTimeout(r, 0));
    expect(seen.at(-1)).toEqual(['from-coach']);

    /* Nothing changed, so nothing is announced. */
    const before = seen.length;
    await mine.refresh();
    await new Promise((r) => setTimeout(r, 0));
    expect(seen.length).toBe(before);
    off();
  });

  it('rejects a save the server refuses, with a code the app can show', async () => {
    const store = createApiStore({ request: transport(w.parentA), resolve: resolver(w.playerB) });
    await expect(store.collection('t/a').doc('x').set({ v: 1 })).rejects.toMatchObject({ code: 'no_access' });
  });

  it('reports a refused read to the error callback', async () => {
    const store = createApiStore({ request: transport(w.parentA), resolve: resolver(w.playerB) });
    const err = await new Promise((resolve) => store.collection('t/a').onSnapshot(() => resolve(null), resolve));
    expect(err).toMatchObject({ code: 'no_access' });
  });

  it('says so when the session has ended', async () => {
    let lost = 0;
    const store = createApiStore({ request: transport('not-a-session-not-a-session-not-a-session-000'), resolve: resolver(w.playerA), onAuthLost: () => lost++ });
    await expect(store.collection('t/a').doc('x').set({ v: 1 })).rejects.toMatchObject({ status: 401 });
    expect(lost).toBe(1);
  });

  it('gives up a refresh while the network is down, without holding up a save', async () => {
    const player = await freshPlayer();
    const real = transport(w.owner);
    let down = false;
    const net = (method, ...a) => (down && method === 'GET' ? Promise.reject(new TypeError('Failed to fetch')) : real(method, ...a));
    const store = createApiStore({ request: net, resolve: resolver(player), retryMs: 5 });
    const off = store.collection('t/a').onSnapshot(() => {});
    await first(store, 't/a');
    down = true;
    await store.refresh();
    await store.collection('t/a').doc('still-saves').set({ v: 1 });
    down = false;
    await store.refresh();
    expect((await first(store, 't/a')).docs.map((d) => d.id)).toEqual(['still-saves']);
    off();
  });

  it('marks a save that could not be sent, so the app can queue it', async () => {
    const store = createApiStore({ request: () => Promise.reject(new TypeError('Failed to fetch')), resolve: resolver(w.playerA) });
    await expect(store.collection('t/a').doc('x').set({ v: 1 })).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('keeps trying a read while the network is down, then delivers', async () => {
    const player = await freshPlayer();
    const real = transport(w.owner);
    let down = 2;
    const flaky = (...a) => (down-- > 0 ? Promise.reject(new TypeError('Failed to fetch')) : real(...a));
    const store = createApiStore({ request: flaky, resolve: resolver(player), retryMs: 5 });
    const snap = await first(store, 't/a');
    expect(snap.docs).toEqual([]);
    expect(snap.metadata.fromCache).toBe(false);
  });
});
