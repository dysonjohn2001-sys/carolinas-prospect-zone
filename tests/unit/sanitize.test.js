import { describe, expect, it } from 'vitest';
import { cleanResult } from '../../src/coach/sanitize.js';

const EMPTY = {
  summary: '',
  confidence: 'low',
  viewNote: '',
  strengths: [],
  findings: [],
  mainFix: '',
  drills: [],
  cues: [],
  tellPlayer: '',
  nextVideo: '',
};

describe('cleanResult', () => {
  it('returns a safe empty review for anything that is not an object', () => {
    for (const bad of [null, undefined, 'text', 42, []]) expect(cleanResult(bad)).toEqual(EMPTY);
  });

  it('keeps a well-formed review', () => {
    const r = cleanResult({
      summary: 'Good swing.',
      confidence: 'high',
      viewNote: 'Side view.',
      strengths: ['Balanced'],
      findings: [{ title: 'Head moves', evidence: 'frames 2-3', why: 'Tracking', priority: 1 }],
      mainFix: 'Quiet head',
      drills: [{ name: 'Tee', existingDrill: 'Tee work', category: 'hitting', how: 'Set up', kid: 'Eyes on it', cues: 'Still head', sets: 3, reps: 8, mistakes: 'Lunging' }],
      cues: ['Still head'],
      tellPlayer: 'Nice work.',
      nextVideo: 'Film from the side.',
    });
    expect(r.confidence).toBe('high');
    expect(r.findings).toEqual([{ title: 'Head moves', evidence: 'frames 2-3', why: 'Tracking', priority: 1 }]);
    expect(r.drills[0]).toMatchObject({ name: 'Tee', existingDrill: 'Tee work', category: 'hitting', sets: 3, reps: 8 });
    expect(r.tellPlayer).toBe('Nice work.');
  });

  it('falls back to low confidence for an unknown value', () => {
    expect(cleanResult({ confidence: 'certain' }).confidence).toBe('low');
    expect(cleanResult({ confidence: 5 }).confidence).toBe('low');
  });

  it('caps every text length', () => {
    const long = 'x'.repeat(5000);
    const r = cleanResult({
      summary: long,
      viewNote: long,
      mainFix: long,
      tellPlayer: long,
      nextVideo: long,
      strengths: [long],
      cues: [long],
      findings: [{ title: long, evidence: long, why: long }],
      drills: [{ name: long, existingDrill: long, how: long, kid: long, cues: long, mistakes: long }],
    });
    expect(r.summary).toHaveLength(800);
    expect(r.viewNote).toHaveLength(400);
    expect(r.mainFix).toHaveLength(300);
    expect(r.tellPlayer).toHaveLength(400);
    expect(r.nextVideo).toHaveLength(400);
    expect(r.strengths[0]).toHaveLength(200);
    expect(r.cues[0]).toHaveLength(80);
    expect(r.findings[0]).toMatchObject({ title: 'x'.repeat(120) });
    expect(r.findings[0].evidence).toHaveLength(300);
    expect(r.drills[0].name).toHaveLength(80);
    expect(r.drills[0].existingDrill).toHaveLength(80);
    expect(r.drills[0].how).toHaveLength(600);
  });

  it('caps every list length', () => {
    const many = (n, v) => Array.from({ length: n }, () => v);
    const r = cleanResult({
      strengths: many(20, 'a'),
      cues: many(20, 'b'),
      findings: many(20, { title: 't' }),
      drills: many(20, { name: 'd' }),
    });
    expect(r.strengths).toHaveLength(5);
    expect(r.cues).toHaveLength(6);
    expect(r.findings).toHaveLength(4);
    expect(r.drills).toHaveLength(4);
  });

  it('drops entries of the wrong type instead of showing them', () => {
    const r = cleanResult({
      summary: { html: '<b>x</b>' },
      strengths: ['ok', 7, null, { a: 1 }],
      cues: 'not a list',
      findings: [null, { evidence: 'no title' }, { title: 'kept', priority: 'first' }],
      drills: [null, { how: 'no name' }, { name: 'kept', category: 'juggling', existingDrill: 12, sets: 'three', reps: '8' }],
    });
    expect(r.summary).toBe('');
    expect(r.strengths).toEqual(['ok']);
    expect(r.cues).toEqual([]);
    expect(r.findings).toEqual([{ title: 'kept', evidence: '', why: '', priority: 2 }]);
    expect(r.drills).toHaveLength(1);
    expect(r.drills[0]).toMatchObject({ name: 'kept', category: 'hitting', existingDrill: null, sets: null, reps: 8 });
  });

  it('passes markup through as plain text; escaping happens when it is shown', () => {
    expect(cleanResult({ summary: '<script>alert(1)</script>' }).summary).toBe('<script>alert(1)</script>');
  });
});
