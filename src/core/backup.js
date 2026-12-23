/*
 * Reading a full backup from the old single-family app, before anything is sent.
 *
 *   planImport(text) -> { ok, message, records: [{ coll, id, data }], counts, total, left: [{ coll, id, why }] }
 *
 * It only reads and decides; src/views/import.js does the sending. A file that
 * cannot be read in full is refused whole, with one plain sentence.
 *
 * Two things change on the way in:
 *  - A saved review's "what to tell the player" key becomes `tellPlayer`. The
 *    old key carried a first name, so it is matched by shape, never spelled here.
 *  - A clip's file is not in a backup. A clip with notes or a review comes over
 *    without its file; one with neither is left out and listed in `left`.
 */
import { COLLS } from './constants.js';

/* The same limits the server applies (api/src/data.js). */
const DOC_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_DOC_BYTES = 512 * 1024;
const MAX_RECORDS = 5000;
const OLD_TELL_KEY = /^tell[A-Z]/;
const FILE_KEYS = ['assetId', 'contentType', 'size', 'shrunk'];
const CLIP_TEXT = ['title', 'wentWell', 'workOn', 'feedback'];

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const refuse = (message) => ({ ok: false, message, records: [], counts: {}, total: 0, left: [] });
const bytes = (v) => new TextEncoder().encode(JSON.stringify(v)).length;

function mapReview(result) {
  if (!isObject(result)) return result;
  const out = {};
  let told = result.tellPlayer;
  for (const [k, v] of Object.entries(result)) {
    if (k === 'tellPlayer') continue;
    if (OLD_TELL_KEY.test(k)) {
      if (told === undefined) told = v;
      continue;
    }
    out[k] = v;
  }
  if (told !== undefined) out.tellPlayer = told;
  return out;
}

/* Returns the clip record to store, or null when nothing worth keeping is left without its file. */
function mapClip(data) {
  const clip = { ...data };
  if (Array.isArray(clip.analyses)) clip.analyses = clip.analyses.map((a) => (isObject(a) ? { ...a, result: mapReview(a.result) } : a));
  if (!clip.assetId) return clip;
  const hasText = CLIP_TEXT.some((k) => typeof clip[k] === 'string' && clip[k].trim());
  const hasReview = Array.isArray(clip.analyses) && clip.analyses.length > 0;
  if (!hasText && !hasReview && !clip.url) return null;
  for (const k of FILE_KEYS) delete clip[k];
  clip.fileLeftBehind = true;
  return clip;
}

export function planImport(text) {
  let backup;
  try {
    backup = JSON.parse(text);
  } catch {
    return refuse("That file isn't a backup this app can read. Choose the full backup (.json) from the old app.");
  }
  if (!isObject(backup) || !COLLS.some((c) => c in backup)) {
    return refuse("That file doesn't look like a full backup. Choose the full backup (.json) from the old app.");
  }

  const byKey = new Map();
  const left = [];
  for (const coll of COLLS) {
    const rows = backup[coll];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) return refuse(`The ${coll} part of that backup can't be read, so nothing was brought in.`);
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const where = `Record ${i + 1} in ${coll}`;
      if (!isObject(row)) return refuse(`${where} can't be read, so nothing was brought in.`);
      if (typeof row.id !== 'string' || !DOC_ID.test(row.id)) return refuse(`${where} has no usable id, so nothing was brought in.`);
      const { id, ...rest } = row;
      const data = coll === 'journal' ? mapClip(rest) : rest;
      const key = coll + '/' + id;
      if (data === null) {
        byKey.delete(key);
        left.push({ coll, id, why: 'file' });
        continue;
      }
      if (bytes({ data }) > MAX_DOC_BYTES) return refuse(`${where} is too large to store, so nothing was brought in.`);
      byKey.set(key, { coll, id, data });
    }
  }

  const records = [...byKey.values()];
  if (!records.length) return refuse('That backup has no records in it.');
  if (records.length > MAX_RECORDS) return refuse(`That backup has more than ${MAX_RECORDS} records. Ask for help before bringing it in.`);
  const counts = Object.fromEntries(COLLS.map((c) => [c, records.filter((r) => r.coll === c).length]));
  return { ok: true, message: '', records, counts, total: records.length, left };
}
