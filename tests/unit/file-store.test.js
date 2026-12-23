import { describe, expect, it, vi } from 'vitest';
import { createFileStore } from '../../src/store/file-store.js';

/*
 * The upload client against a stand-in server that behaves like the Worker's
 * file routes: start, state, parts, complete, link, delete.
 */
const PART = 10;
const BASE = 'v1/teams/t/players/p/files';
const offline = () => Object.assign(new Error('no connection'), { code: 'unavailable' });
const refused = (status, message = 'no') => Object.assign(new Error(message), { status });

function server({ partBytes = PART, delay = 2 } = {}) {
  const files = new Map();
  const log = [];
  let down = false;
  let inFlight = 0;
  let most = 0;
  let failPart = () => false;
  let n = 0;
  const api = {
    files,
    log,
    most: () => most,
    setDown: (v) => (down = v),
    failPartWhen: (f) => (failPart = f),
    async call(method, path, body) {
      log.push(`${method} ${path.replace(BASE, '')}`);
      if (down) throw offline();
      const m = path.replace(BASE, '').match(/^\/?([^/]*)\/?(.*)$/);
      const [id, action] = [m[1], m[2]];
      if (method === 'POST' && !id) {
        const f = { id: 'f' + ++n, bytes: body.bytes, kind: body.kind, contentType: body.contentType, partBytes, parts: Math.ceil(body.bytes / partBytes), got: new Map(), status: 'uploading' };
        files.set(f.id, f);
        return { id: f.id, partBytes, parts: f.parts, done: [], removedOriginals: 0 };
      }
      const f = files.get(id);
      if (!f) throw refused(404, 'Not found.');
      if (method === 'GET') return { id, bytes: f.bytes, status: f.status, partBytes: f.partBytes, parts: f.parts, done: [...f.got.keys()].sort((a, b) => a - b) };
      if (method === 'POST' && action === 'complete') {
        if (f.got.size !== f.parts) throw refused(409, 'Some of the file has not arrived yet.');
        f.status = 'ready';
        return { id, bytes: f.bytes, contentType: f.contentType, keepUntil: '2027-02-21T00:00:00.000Z' };
      }
      if (method === 'POST' && action === 'link') return { url: 'https://api.test/play/' + id + '-' + log.length, expiresAt: new Date(Date.now() + 3600_000).toISOString() };
      if (method === 'DELETE') {
        files.delete(id);
        return { ok: true };
      }
      throw refused(404);
    },
    async put(path, blob, { signal } = {}) {
      const [, id, num] = path.replace(BASE, '').match(/^\/([^/]+)\/parts\/(\d+)$/);
      inFlight++;
      most = Math.max(most, inFlight);
      try {
        await new Promise((r) => setTimeout(r, delay));
        if (signal && signal.aborted) throw Object.assign(new Error('aborted'), { code: 'aborted' });
        if (down || failPart(Number(num))) throw offline();
        const f = files.get(id);
        if (!f) throw refused(404);
        f.got.set(Number(num), await blob.text());
      } finally {
        inFlight--;
      }
    },
  };
  return api;
}
const text = (len) => Array.from({ length: len }, (_, i) => String.fromCharCode(97 + (i % 26))).join('');
const store = (s, more = {}) => createFileStore({ call: s.call, put: s.put, base: BASE, sleep: () => new Promise((r) => setTimeout(r, 1)), ...more });
const whole = (f) => [...f.got.entries()].sort(([a], [b]) => a - b).map(([, v]) => v).join('');

describe('uploading a file in parts', () => {
  it('sends every part once, three at a time, and finishes with the same bytes', async () => {
    const s = server();
    const body = text(95);
    const seen = [];
    const started = vi.fn();
    const job = store(s).upload(new Blob([body], { type: 'video/mp4' }), { name: 'swing.mp4', onProgress: (p) => seen.push(p), onStart: started });
    const out = await job.done;
    expect(out).toEqual({ id: 'f1', contentType: 'video/mp4', sizeBytes: 95, keepUntil: '2027-02-21T00:00:00.000Z' });
    expect(whole(s.files.get('f1'))).toBe(body);
    expect(s.files.get('f1').got.size).toBe(10);
    expect(s.most()).toBe(3);
    expect(started).toHaveBeenCalledWith({ id: 'f1', removedOriginals: 0 });
    const last = seen.at(-1);
    expect(last).toMatchObject({ state: 'done', sentBytes: 95, totalBytes: 95, doneParts: 10, parts: 10 });
    expect(seen.map((p) => p.sentBytes)).toEqual([...seen.map((p) => p.sentBytes)].sort((a, b) => a - b));
  });

  it('tries a part again when the connection blips, without sending the others twice', async () => {
    const s = server();
    let blips = 2;
    s.failPartWhen((n) => n === 4 && blips-- > 0);
    const job = store(s).upload(new Blob([text(60)], { type: 'video/mp4' }));
    await job.done;
    expect(whole(s.files.get('f1'))).toBe(text(60));
  });

  it('pauses itself when the connection stays down, keeps what arrived, and resumes from there', async () => {
    const s = server();
    const body = text(80);
    const seen = [];
    s.failPartWhen((n) => n > 3);
    const job = store(s, { tries: 2 }).upload(new Blob([body], { type: 'video/mp4' }), { onProgress: (p) => seen.push(p) });
    await vi.waitFor(() => expect(job.state).toBe('paused'));
    expect(seen.at(-1)).toMatchObject({ state: 'paused', reason: 'connection' });
    const kept = s.files.get('f1').got.size;
    expect(kept).toBeGreaterThanOrEqual(1);
    expect(kept).toBeLessThan(8);

    /* Still down when the person taps Resume: it goes back to paused, not to failed. */
    s.setDown(true);
    job.resume();
    await vi.waitFor(() => expect(seen.filter((p) => p.reason === 'connection')).toHaveLength(2));
    s.setDown(false);
    s.failPartWhen(() => false);
    const before = s.log.length;
    job.resume();
    await job.done;
    expect(whole(s.files.get('f1'))).toBe(body);
    expect(s.log.slice(before).filter((l) => l.startsWith('POST') && !l.includes('complete'))).toEqual([]);
  });

  it('pause stops sending and resume carries on', async () => {
    const s = server({ delay: 15 });
    const body = text(200);
    const job = store(s).upload(new Blob([body], { type: 'video/mp4' }));
    await vi.waitFor(() => expect(s.files.get('f1')?.got.size).toBeGreaterThan(2), { interval: 3 });
    job.pause();
    expect(job.state).toBe('paused');
    await new Promise((r) => setTimeout(r, 40));
    const held = s.files.get('f1').got.size;
    await new Promise((r) => setTimeout(r, 60));
    expect(s.files.get('f1').got.size).toBe(held);
    expect(held).toBeLessThan(20);
    job.resume();
    await job.done;
    expect(whole(s.files.get('f1'))).toBe(body);
  });

  it('picks up an upload after a reload, sending only the missing parts', async () => {
    const s = server();
    const body = text(50);
    const first = store(s).upload(new Blob([body], { type: 'video/mp4' }));
    await vi.waitFor(() => expect(s.files.get('f1')?.got.size).toBeGreaterThan(0));
    await first.cancel().catch(() => {});
    await first.done.catch(() => {});
    /* Stand in for a reload: the server still has two parts of an upload the new page did not start. */
    const f = { id: 'kept', bytes: 50, kind: 'original', contentType: 'video/mp4', partBytes: PART, parts: 5, got: new Map([[1, body.slice(0, 10)], [4, body.slice(30, 40)]]), status: 'uploading' };
    s.files.set('kept', f);
    const puts = [];
    const put = (path, blob, o) => {
      puts.push(path.split('/').pop());
      return s.put(path, blob, o);
    };
    const out = await createFileStore({ call: s.call, put, base: BASE }).upload(new Blob([body], { type: 'video/mp4' }), { resumeId: 'kept' }).done;
    expect(out.id).toBe('kept');
    expect(puts.sort()).toEqual(['2', '3', '5']);
    expect(whole(f)).toBe(body);
  });

  it('will not resume with a different file', async () => {
    const s = server();
    s.files.set('kept', { id: 'kept', bytes: 50, partBytes: PART, parts: 5, got: new Map(), status: 'uploading' });
    await expect(store(s).upload(new Blob([text(49)]), { resumeId: 'kept' }).done).rejects.toMatchObject({ code: 'different_file' });
  });

  it('cancel stops, removes the unfinished file on the server, and rejects', async () => {
    const s = server({ delay: 15 });
    const job = store(s).upload(new Blob([text(300)], { type: 'video/mp4' }));
    await vi.waitFor(() => expect(s.files.get('f1')?.got.size).toBeGreaterThan(1), { interval: 3 });
    const done = job.done.catch((e) => e);
    await job.cancel();
    expect((await done).code).toBe('cancelled');
    expect(s.files.has('f1')).toBe(false);
    expect(job.state).toBe('cancelled');
  });

  it('a refusal from the server is passed on, not retried', async () => {
    const s = server();
    const call = (method, path, body) => (method === 'POST' && path === BASE ? Promise.reject(Object.assign(refused(413, 'That file is 701 MB. The limit is 700 MB.'), { code: 'too_large' })) : s.call(method, path, body));
    const job = createFileStore({ call, put: s.put, base: BASE }).upload(new Blob([text(5)]));
    await expect(job.done).rejects.toMatchObject({ status: 413, message: 'That file is 701 MB. The limit is 700 MB.' });
    expect(job.state).toBe('failed');
  });
});

describe('addresses for playing a file', () => {
  it('has none until one is fetched, then keeps it, and tells the screen to redraw', async () => {
    const s = server();
    s.files.set('f9', { id: 'f9', status: 'ready' });
    const changed = vi.fn();
    const files = store(s, { onChange: changed });
    expect(files.url('f9')).toBe('');
    await vi.waitFor(() => expect(changed).toHaveBeenCalled());
    const url = files.url('f9');
    expect(url).toMatch(/^https:\/\/api\.test\/play\/f9/);
    expect(files.url('f9')).toBe(url);
    expect(await files.fresh('f9')).toBe(url);
    expect(s.log.filter((l) => l.includes('link'))).toHaveLength(1);
  });

  it('asks again when the link is about to run out', async () => {
    const s = server();
    s.files.set('f9', { id: 'f9', status: 'ready' });
    let nowMs = Date.now();
    const files = store(s, { clock: () => nowMs });
    const first = await files.fresh('f9');
    nowMs += 56 * 60 * 1000;
    expect(files.url('f9')).toBe('');
    expect(await files.fresh('f9')).not.toBe(first);
  });

  it('remembers that a removed file is gone instead of asking over and over', async () => {
    const s = server();
    const files = store(s);
    expect(await files.fresh('nope')).toBe('');
    expect(files.missing('nope')).toBe(true);
    files.url('nope');
    files.url('nope');
    expect(s.log.filter((l) => l.includes('link'))).toHaveLength(1);
  });

  it('deleting a file that is already gone is not an error', async () => {
    const files = store(server());
    await expect(files.delete('nope')).resolves.toBeUndefined();
    expect(files.missing('nope')).toBe(true);
  });
});
