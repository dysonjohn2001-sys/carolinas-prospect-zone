import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { repsOf, rangeStats, planStreak } from '../../src/core/stats.js';
import { S } from '../../src/core/state.js';

/* Tuesday 22 December 2026, mid-afternoon Eastern. The week runs Mon 21 to Sun 27. */
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-22T20:00:00Z'));
  S.workouts = new Map();
  S.meta = new Map();
});
afterEach(() => vi.useRealTimers());

let n = 0;
const add = (w) => {
  const id = 'w' + ++n;
  S.workouts.set(id, { id, status: 'completed', ...w });
};

describe('repsOf', () => {
  it('multiplies sets by reps, treats missing sets as one, and adds extra reps', () => {
    expect(repsOf({ items: [{ sets: 3, reps: 8 }, { reps: 10 }, { sets: 2 }], extraReps: 5 })).toBe(39);
  });
  it('is zero for a workout with no drills', () => {
    expect(repsOf({})).toBe(0);
    expect(repsOf({ items: [] })).toBe(0);
  });
  it('accepts numbers stored as text', () => expect(repsOf({ items: [{ sets: '2', reps: '5' }] })).toBe(10));
});

describe('rangeStats', () => {
  it('counts completed and modified sessions as done, and nothing else', () => {
    add({ date: '2026-12-21', duration: 30, pitchCount: 20, throwCount: 15, items: [{ sets: 3, reps: 8 }] });
    add({ date: '2026-12-22', status: 'modified', duration: 15 });
    add({ date: '2026-12-23', status: 'planned', duration: 45 });
    add({ date: '2026-12-24', status: 'skipped', duration: 45 });
    add({ date: '2026-12-28', duration: 99 });
    const st = rangeStats('2026-12-21', '2026-12-27');
    expect(st.all).toHaveLength(4);
    expect(st.sessions).toBe(2);
    expect(st.min).toBe(45);
    expect(st.reps).toBe(24);
    expect(st.pitches).toBe(20);
    expect(st.throws).toBe(15);
    expect(st.planned).toHaveLength(1);
    expect(st.skipped).toHaveLength(1);
  });

  it('includes both end dates', () => {
    add({ date: '2026-12-21' });
    add({ date: '2026-12-27' });
    expect(rangeStats('2026-12-21', '2026-12-27').sessions).toBe(2);
  });

  it('is all zeros for an empty range', () => {
    expect(rangeStats('2026-01-01', '2026-01-07')).toMatchObject({ sessions: 0, min: 0, reps: 0, pitches: 0, throws: 0 });
  });
});

describe('planStreak', () => {
  const week = (monday, count) => {
    for (let i = 0; i < count; i++) add({ date: monday.slice(0, 8) + String(+monday.slice(8) + i).padStart(2, '0') });
  };

  it('is zero with no workouts', () => expect(planStreak()).toBe(0));

  it('counts back through consecutive weeks that met the target of 3', () => {
    week('2026-12-14', 3);
    week('2026-12-07', 3);
    week('2026-11-30', 2);
    week('2026-11-23', 3);
    expect(planStreak()).toBe(2);
  });

  it('adds the current week once it meets the target, and never breaks on an unfinished one', () => {
    week('2026-12-14', 3);
    expect(planStreak()).toBe(1);
    week('2026-12-21', 3);
    expect(planStreak()).toBe(2);
  });

  it('uses the weekly target from settings', () => {
    S.meta.set('settings', { weeklyTarget: 1 });
    week('2026-12-14', 1);
    week('2026-12-07', 1);
    expect(planStreak()).toBe(2);
  });
});
