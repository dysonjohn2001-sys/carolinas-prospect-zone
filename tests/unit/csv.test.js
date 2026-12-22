import { describe, expect, it } from 'vitest';
import { csvCell, toCSV } from '../../src/core/csv.js';

describe('csvCell', () => {
  it('leaves plain values alone', () => {
    expect(csvCell('Tee work')).toBe('Tee work');
    expect(csvCell(30)).toBe('30');
    expect(csvCell(0)).toBe('0');
  });
  it('turns empty values into empty cells', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });
  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line one\nline two')).toBe('"line one\nline two"');
  });
  it('joins lists with a semicolon', () => expect(csvCell(['Hitting', 'Fielding'])).toBe('Hitting; Fielding'));
});

describe('toCSV', () => {
  const head = [
    ['date', (r) => r.date],
    ['notes', (r) => r.notes],
    ['cats', (r) => r.cats],
  ];

  it('starts with a byte-order mark and uses CRLF line endings', () => {
    const out = toCSV(head, [{ date: '2026-12-22', notes: 'ok', cats: ['Hitting'] }]);
    expect(out.charCodeAt(0)).toBe(0xfeff);
    expect(out.slice(1)).toBe('date,notes,cats\r\n2026-12-22,ok,Hitting');
  });

  it('quotes a value once, not twice', () => {
    const out = toCSV(head, [{ date: '2026-12-22', notes: 'Good, "quick" hands', cats: [] }]);
    expect(out.split('\r\n')[1]).toBe('2026-12-22,"Good, ""quick"" hands",');
  });

  it('writes only the header for no rows', () => expect(toCSV(head, []).slice(1)).toBe('date,notes,cats'));
});
