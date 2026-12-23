/*
 * Stored files when there is a backend: clips and photos in the team's
 * private bucket, reached through the Worker (api/src/files.js).
 *
 *   const files = createFileStore({ call, put, base, onChange })
 *   files.upload(blob, { type, kind, name, onProgress, resumeId, onStart })  -> job
 *       job.done      Promise of { id, contentType, sizeBytes, keepUntil }
 *       job.pause(), job.resume(), job.cancel()
 *   files.url(id)     an address for a <video> or <img>, or '' until one has been fetched
 *   files.fresh(id)   Promise of that address (asks the server for a one-hour link)
 *   files.missing(id) true once the server has said the file is gone
 *   files.delete(id), files.star(id, on), files.list(), files.storage()
 *   files.consent(), files.setConsent(on)   a guardian's yes or no to storing video of this player
 *
 * A file goes up in parts, three at a time. A part that fails for lack of a
 * connection is tried again with a growing wait; after a few tries the upload
 * pauses itself and says so, and resume() carries on from the parts the
 * server already has. Nothing is ever sent twice on purpose, and sending a
 * part twice by accident is harmless.
 *
 * `call(method, path, body)` and `put(path, blob, { signal })` reject with a
 * `status` when the server answered and without one when the network failed.
 */
export const MAX_UPLOAD_BYTES = 700 * 1048576;
export const SMALL_MAX_BYTES = 32 * 1048576;
/* A video this size or smaller is stored as its own playback copy; a larger one is the "original". */
export const PLAYBACK_MAX_BYTES = 30 * 1048576;

const LINK_MARGIN_MS = 5 * 60 * 1000;

export function createFileStore({ call, put, base, onChange = () => {}, parallel = 3, tries = 5, waitMs = 1000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), clock = () => Date.now() }) {
  const links = new Map();
  const gone = new Set();
  const asking = new Map();
  const at = (id, rest = '') => `${base}/${encodeURIComponent(id)}${rest}`;

  function upload(blob, { type, kind = 'original', name = '', onProgress = () => {}, resumeId = null, onStart = () => {} } = {}) {
    const contentType = (type || blob.type || 'application/octet-stream').split(';')[0];
    let state = 'starting';
    let id = resumeId;
    let partBytes = 0;
    let parts = 0;
    let done = new Set();
    let aborters = new Set();
    let wake = () => {};
    let startedAt = 0;
    let sentNow = 0;
    let finish;
    let fail;
    const result = new Promise((res, rej) => {
      finish = res;
      fail = rej;
    });

    const sentBytes = () => [...done].reduce((sum, n) => sum + (n < parts ? partBytes : blob.size - partBytes * (parts - 1)), 0);
    function report(extra = {}) {
      const sent = sentBytes();
      const secs = (clock() - startedAt) / 1000;
      const bps = secs > 0.5 && sentNow > 0 ? sentNow / secs : 0;
      onProgress({ state, id, sentBytes: sent, totalBytes: blob.size, parts, doneParts: done.size, bytesPerSecond: bps, secondsLeft: bps ? (blob.size - sent) / bps : null, ...extra });
    }
    const stopAll = () => {
      for (const a of aborters) a.abort();
      aborters = new Set();
    };

    async function sendPart(n) {
      const from = (n - 1) * partBytes;
      const piece = blob.slice(from, Math.min(blob.size, from + partBytes));
      let wait = waitMs;
      for (let attempt = 1; ; attempt++) {
        if (state !== 'uploading') return false;
        const aborter = new AbortController();
        aborters.add(aborter);
        try {
          await put(at(id, '/parts/' + n), piece, { signal: aborter.signal });
          aborters.delete(aborter);
          return true;
        } catch (err) {
          aborters.delete(aborter);
          if (state !== 'uploading') return false;
          if (err && err.status) throw err;
          if (attempt >= tries) {
            /* The connection is not coming back soon: pause, keep what arrived, and let the person resume. */
            state = 'paused';
            stopAll();
            report({ reason: 'connection' });
            return false;
          }
          report({ waiting: true });
          await sleep(wait);
          wait = Math.min(wait * 2, 30000);
        }
      }
    }

    async function run() {
      try {
        if (!id) {
          const s = await call('POST', base, { kind, bytes: blob.size, contentType, name });
          ({ id, partBytes, parts } = s);
          done = new Set(s.done || []);
          onStart({ id, removedOriginals: s.removedOriginals || 0 });
        }
        for (;;) {
          if (state === 'cancelled') return;
          /* Ask what the server already has: after a pause or a reload it may be more than this page knows. */
          let seen;
          try {
            seen = await call('GET', at(id));
          } catch (err) {
            if (err && err.status) throw err;
            /* Still no connection: stay paused until the person tries again. */
            state = 'paused';
            report({ reason: 'connection' });
            await new Promise((r) => (wake = r));
            continue;
          }
          if (seen.bytes !== blob.size) throw Object.assign(new Error('That is not the same file as the upload that was started.'), { code: 'different_file' });
          ({ partBytes, parts } = seen);
          done = new Set(seen.done || []);
          if (seen.status === 'ready') break;
          state = 'uploading';
          startedAt = clock();
          sentNow = 0;
          report();
          const todo = [];
          for (let n = 1; n <= parts; n++) if (!done.has(n)) todo.push(n);
          const worker = async () => {
            for (;;) {
              const n = todo.shift();
              if (n === undefined || state !== 'uploading') return;
              if (await sendPart(n)) {
                done.add(n);
                sentNow += n < parts ? partBytes : blob.size - partBytes * (parts - 1);
                report();
              }
            }
          };
          await Promise.all(Array.from({ length: Math.min(parallel, todo.length) }, worker));
          if (state === 'cancelled') return;
          if (state === 'paused') {
            await new Promise((r) => (wake = r));
            if (state === 'cancelled') return;
            continue;
          }
          if (done.size === parts) break;
        }
        state = 'finishing';
        report();
        const f = await call('POST', at(id, '/complete'));
        state = 'done';
        report();
        finish({ id, contentType: f.contentType || contentType, sizeBytes: f.bytes || blob.size, keepUntil: f.keepUntil || null });
      } catch (err) {
        if (state === 'cancelled') return;
        state = 'failed';
        stopAll();
        fail(err);
      }
    }
    run();

    return {
      done: result,
      get id() {
        return id;
      },
      get state() {
        return state;
      },
      pause() {
        if (state !== 'uploading') return;
        state = 'paused';
        stopAll();
        report({ reason: 'asked' });
      },
      resume() {
        if (state !== 'paused') return;
        state = 'resuming';
        wake();
      },
      async cancel() {
        if (state === 'done' || state === 'cancelled') return;
        state = 'cancelled';
        stopAll();
        wake();
        fail(Object.assign(new Error('Upload cancelled.'), { code: 'cancelled' }));
        if (id) {
          try {
            await call('DELETE', at(id));
          } catch {
            /* the daily clean-up removes an unfinished upload after a week */
          }
        }
      },
    };
  }

  function fresh(id) {
    if (!id) return Promise.resolve('');
    const have = links.get(id);
    if (have && have.expires - clock() > LINK_MARGIN_MS) return Promise.resolve(have.url);
    if (asking.has(id)) return asking.get(id);
    const p = call('POST', at(id, '/link'))
      .then((l) => {
        links.set(id, { url: l.url, expires: new Date(l.expiresAt).getTime() });
        gone.delete(id);
        return l.url;
      })
      .catch((err) => {
        if (err && err.status === 404) {
          gone.add(id);
          links.delete(id);
          return '';
        }
        throw err;
      })
      .finally(() => {
        asking.delete(id);
        onChange();
      });
    asking.set(id, p);
    return p;
  }

  return {
    remote: true,
    upload,
    fresh,
    url(id) {
      const have = links.get(id);
      if (have && have.expires - clock() > LINK_MARGIN_MS) return have.url;
      if (id && !gone.has(id)) fresh(id).catch(() => {});
      return '';
    },
    missing: (id) => gone.has(id),
    async delete(id) {
      try {
        await call('DELETE', at(id));
      } catch (err) {
        if (!err || err.status !== 404) throw err;
      }
      links.delete(id);
      gone.add(id);
    },
    star: (id, on) => call('PUT', at(id, '/star'), { starred: !!on }),
    list: async () => (await call('GET', base)).files,
    storage: (teamPath) => call('GET', teamPath + '/storage'),
    /* Whether a guardian has agreed to store video of this player: { video: { givenAt } | null, canGive }. */
    consent: () => call('GET', base.replace(/\/files$/, '/consent')),
    setConsent: (on) => call('PUT', base.replace(/\/files$/, '/consent'), { video: !!on }),
  };
}
