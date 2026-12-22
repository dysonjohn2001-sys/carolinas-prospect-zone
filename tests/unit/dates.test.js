import { afterEach, describe, expect, it, vi } from 'vitest';
import { TZ, todayStr, addDays, dow, wkStart, monStart, monEnd, fmtD } from '../../src/core/dates.js';

afterEach(() => vi.useRealTimers());

const at = (iso) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(iso));
};

describe('todayStr uses Eastern Time', () => {
  it('names the zone', () => expect(TZ).toBe('America/New_York'));

  it('stays on the previous day until midnight Eastern (standard time, UTC-5)', () => {
    at('2026-12-23T04:59:00Z');
    expect(todayStr()).toBe('2026-12-22');
    at('2026-12-23T05:00:00Z');
    expect(todayStr()).toBe('2026-12-23');
  });

  it('stays on the previous day until midnight Eastern (daylight time, UTC-4)', () => {
    at('2026-07-01T03:59:00Z');
    expect(todayStr()).toBe('2026-06-30');
    at('2026-07-01T04:00:00Z');
    expect(todayStr()).toBe('2026-07-01');
  });
});

describe('addDays', () => {
  it('crosses months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });
  it('is not thrown off by clock changes', () => {
    expect(addDays('2026-03-07', 1)).toBe('2026-03-08');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
  });
  it('knows leap years', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
});

describe('weeks start on Monday', () => {
  it('reports the day of week with Sunday as 0', () => {
    expect(dow('2026-12-27')).toBe(0);
    expect(dow('2026-12-21')).toBe(1);
  });
  it('maps every day of a week to its Monday', () => {
    for (const d of ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']) {
      expect(wkStart(d)).toBe('2026-12-21');
    }
    expect(wkStart('2026-12-28')).toBe('2026-12-28');
  });
  it('reaches back across a year boundary', () => expect(wkStart('2027-01-01')).toBe('2026-12-28'));
});

describe('months', () => {
  it('finds the first day', () => expect(monStart('2026-02-17')).toBe('2026-02-01'));
  it('finds the last day', () => {
    expect(monEnd('2026-02-01')).toBe('2026-02-28');
    expect(monEnd('2024-02-10')).toBe('2024-02-29');
    expect(monEnd('2026-12-05')).toBe('2026-12-31');
    expect(monEnd('2026-04-30')).toBe('2026-04-30');
  });
});

describe('fmtD', () => {
  it('formats a date without shifting it', () => {
    expect(fmtD('2026-12-22')).toBe('Tue, Dec 22');
    expect(fmtD('2026-01-01', { month: 'long', day: 'numeric', year: 'numeric' })).toBe('January 1, 2026');
  });
  it('returns an empty string for no date', () => {
    expect(fmtD('')).toBe('');
    expect(fmtD(undefined)).toBe('');
  });
});
