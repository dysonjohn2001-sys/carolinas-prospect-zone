import { describe, expect, it } from 'vitest';
import { tokens, hashTerm, scan } from '../../scripts/name-scan-lib.mjs';

const SALT = 'unit-test-salt';
const deny = (...terms) => new Set(terms.map((t) => hashTerm(t, SALT)));

describe('tokens', () => {
  it('splits on anything that is not a letter and lower-cases', () => {
    expect(tokens("Zebra's stripes: 2 of them_here").map((t) => t.word)).toEqual(['zebra', 's', 'stripes', 'of', 'them', 'here']);
  });
  it('splits camelCase and PascalCase so a word inside an identifier is found', () => {
    expect(tokens('tellZebraNow HTMLZebra zebraLab').map((t) => t.word)).toEqual(['tell', 'zebra', 'now', 'html', 'zebra', 'zebra', 'lab']);
  });
  it('records the line each word is on', () => {
    expect(tokens('one\ntwo three\n\nfour').map((t) => t.line)).toEqual([1, 2, 2, 4]);
  });
});

describe('scan', () => {
  it('finds a denied word in prose, identifiers, paths and any letter case', () => {
    const d = deny('zebra');
    for (const text of ['Hey Zebra!', 'r.tellZebra', 'zebra-workouts-2026.csv', 'ZEBRA', 'lab/zebra/drills']) {
      expect(scan(text, d, SALT)).toHaveLength(1);
    }
  });

  it('reports the line and never the word itself', () => {
    const hits = scan('clean line\nanother\nhere is a zebra', deny('zebra'), SALT);
    expect(hits).toEqual([{ line: 3, words: 1 }]);
  });

  it('finds phrases of two and three words, across punctuation', () => {
    const d = deny('blue zebra', 'big blue zebra');
    expect(scan('the Blue-Zebra club', d, SALT)).toHaveLength(1);
    expect(scan('Big blue\nzebra', d, SALT)).toHaveLength(2);
  });

  it('does not flag a longer word that merely contains a denied one', () => {
    expect(scan('zebras and zebrafish', deny('zebra'), SALT)).toEqual([]);
  });

  it('is clean for clean text and for an empty deny-list', () => {
    expect(scan('nothing to see here', deny('zebra'), SALT)).toEqual([]);
    expect(scan('zebra', new Set(), SALT)).toEqual([]);
  });

  it('depends on the salt', () => {
    expect(scan('zebra', deny('zebra'), 'another-salt')).toEqual([]);
  });
});
