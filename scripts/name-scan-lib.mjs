import { createHash } from 'node:crypto';

/*
 * Name scan: checks text for words and phrases that must never appear in this
 * public repository (a player's, parent's or team's name).
 *
 * The deny-list is stored as salted SHA-256 hashes, so the names themselves are
 * not written anywhere in the repository. This keeps them out of plain text and
 * out of search; it is not a secret against someone determined to guess.
 */

export const MAX_PHRASE = 3;

export function hashTerm(term, salt) {
  return createHash('sha256').update(`${salt}:${term.trim().toLowerCase().replace(/\s+/g, ' ')}`).digest('hex');
}

/* Words in order, lower-cased, with camelCase split, each with its line number. */
export function tokens(text) {
  const out = [];
  let line = 1;
  const re = /[A-Za-z]+|\n/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[0] === '\n') {
      line++;
      continue;
    }
    const parts = m[0]
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .toLowerCase()
      .split(' ');
    for (const word of parts) out.push({ word, line });
  }
  return out;
}

/* Returns [{ line, words }] for every denied word or phrase found. Never returns the match itself. */
export function scan(text, denyHashes, salt) {
  if (!denyHashes.size) return [];
  const toks = tokens(text);
  const hits = [];
  const cache = new Map();
  const denied = (phrase) => {
    if (!cache.has(phrase)) cache.set(phrase, denyHashes.has(hashTerm(phrase, salt)));
    return cache.get(phrase);
  };
  for (let i = 0; i < toks.length; i++) {
    let phrase = '';
    for (let n = 1; n <= MAX_PHRASE && i + n <= toks.length; n++) {
      phrase = n === 1 ? toks[i].word : `${phrase} ${toks[i + n - 1].word}`;
      if (denied(phrase)) hits.push({ line: toks[i].line, words: n });
    }
  }
  return hits;
}
