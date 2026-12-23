import { describe, expect, it } from 'vitest';
import { planImport } from '../../src/core/backup.js';

/* A backup in the shape the old app exports: one array per collection, each record carrying its id. */
const video = (i) => ({ id: 'v' + i, title: 'Video ' + i, url: 'https://example.test/v/' + i, status: 'towatch' });
const OLD_TELL_KEY = 'tell' + 'Someone';
const sample = () => ({
  exportedAt: '2026-12-20T12:00:00.000Z',
  timeZone: 'America/New_York',
  workouts: [
    { id: 'w1', date: '2026-12-12', status: 'completed', cats: ['hitting'], items: [] },
    { id: 'w2', date: '2026-12-13', status: 'planned', cats: ['hitting'], items: [{ id: 'a', name: 'Tee work', sets: 3, reps: 8, done: false }] },
  ],
  drills: [{ id: 'd1', name: 'Tee work', category: 'hitting' }],
  videos: Array.from({ length: 49 }, (_, i) => video(i)),
  goals: [],
  journal: [
    { id: 'j-empty', assetId: 'a'.repeat(32), contentType: 'video/mp4', size: 123, shrunk: { w: 1280, h: 720 }, date: '2026-12-22', category: 'hitting', title: '', wentWell: '', workOn: '', feedback: '' },
    {
      id: 'j-notes',
      assetId: 'b'.repeat(32),
      contentType: 'video/mp4',
      size: 456,
      date: '2026-12-22',
      category: 'hitting',
      title: 'Cage',
      wentWell: 'Stayed back',
      analyses: [{ id: 'r1', result: { mainFix: 'Quiet head', [OLD_TELL_KEY]: 'Nice work', cues: ['Eyes level'] } }],
    },
    { id: 'j-link', url: 'https://example.test/clip', date: '2026-12-21', category: 'hitting', title: '' },
  ],
  meta: [{ id: 'settings', weeklyTarget: 3 }],
});
const plan = (b) => planImport(JSON.stringify(b));
const find = (p, coll, id) => p.records.find((r) => r.coll === coll && r.id === id);

describe('planImport', () => {
  it('counts every collection, 49 videos included', () => {
    const p = plan(sample());
    expect(p.ok).toBe(true);
    expect(p.counts).toEqual({ workouts: 2, drills: 1, videos: 49, goals: 0, journal: 2, meta: 1 });
    expect(p.total).toBe(55);
    expect(p.records).toHaveLength(55);
  });

  it('keeps each record whole and takes the id out of the data', () => {
    const p = plan(sample());
    const w = find(p, 'workouts', 'w2');
    expect(w.data).toEqual({ date: '2026-12-13', status: 'planned', cats: ['hitting'], items: [{ id: 'a', name: 'Tee work', sets: 3, reps: 8, done: false }] });
    expect(find(p, 'meta', 'settings').data).toEqual({ weeklyTarget: 3 });
  });

  it('maps the old "what to tell the player" key to tellPlayer and leaves the rest of a review alone', () => {
    const r = find(plan(sample()), 'journal', 'j-notes').data.analyses[0].result;
    expect(r).toEqual({ mainFix: 'Quiet head', tellPlayer: 'Nice work', cues: ['Eyes level'] });
  });

  it('does not overwrite a tellPlayer that is already there', () => {
    const b = sample();
    b.journal[1].analyses[0].result.tellPlayer = 'Already new';
    const r = find(plan(b), 'journal', 'j-notes').data.analyses[0].result;
    expect(r.tellPlayer).toBe('Already new');
    expect(Object.keys(r).filter((k) => /^tell/.test(k))).toEqual(['tellPlayer']);
  });

  it('carries a clip with notes over without its file, and leaves out an empty one', () => {
    const p = plan(sample());
    const kept = find(p, 'journal', 'j-notes').data;
    expect(kept.wentWell).toBe('Stayed back');
    for (const k of ['assetId', 'contentType', 'size', 'shrunk']) expect(kept).not.toHaveProperty(k);
    expect(kept.fileLeftBehind).toBe(true);
    expect(find(p, 'journal', 'j-empty')).toBeUndefined();
    expect(p.left).toEqual([{ coll: 'journal', id: 'j-empty', why: 'file' }]);
  });

  it('keeps a linked clip as it is', () => {
    expect(find(plan(sample()), 'journal', 'j-link').data.url).toBe('https://example.test/clip');
  });

  it('counts a repeated id once, keeping the later record', () => {
    const b = sample();
    b.drills.push({ id: 'd1', name: 'Tee work, renamed', category: 'hitting' });
    const p = plan(b);
    expect(p.counts.drills).toBe(1);
    expect(find(p, 'drills', 'd1').data.name).toBe('Tee work, renamed');
  });

  it('ignores keys it does not know', () => {
    const b = { ...sample(), somethingElse: [{ id: 'x' }] };
    expect(plan(b).total).toBe(55);
  });

  it.each([
    ['not JSON', 'not json at all'],
    ['a list', '[1,2,3]'],
    ['a file with no collections', '{"hello":"world"}'],
    ['a collection that is not a list', JSON.stringify({ videos: { a: 1 } })],
    ['a record with no id', JSON.stringify({ videos: [{ title: 'x' }] })],
    ['a record with an id the server would refuse', JSON.stringify({ videos: [{ id: 'has space', title: 'x' }] })],
    ['a record that is not an object', JSON.stringify({ videos: ['x'] })],
  ])('refuses %s with a plain sentence', (_, text) => {
    const p = planImport(text);
    expect(p.ok).toBe(false);
    expect(p.message).toMatch(/^[A-Z].*\.$/);
    expect(p.message).not.toMatch(/SyntaxError|undefined|at position/);
    expect(p.records).toEqual([]);
  });

  it('refuses a record larger than the server takes', () => {
    const p = plan({ videos: [{ id: 'big', notes: 'x'.repeat(600 * 1024) }] });
    expect(p.ok).toBe(false);
    expect(p.message).toMatch(/too large/);
  });

  it('refuses an empty backup', () => {
    const p = plan({ workouts: [], drills: [], videos: [], goals: [], journal: [], meta: [] });
    expect(p.ok).toBe(false);
    expect(p.message).toMatch(/no records/i);
  });
});
