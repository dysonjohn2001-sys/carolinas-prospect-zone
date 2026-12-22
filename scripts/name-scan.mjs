import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashTerm, scan } from './name-scan-lib.mjs';

/*
 * Usage:
 *   node scripts/name-scan.mjs                 scan every tracked and untracked-but-not-ignored file
 *   node scripts/name-scan.mjs dist            scan a folder as well (for example the build output)
 *   node scripts/name-scan.mjs --add           add terms to the deny-list; reads one term per line from standard input
 *
 * Exit code 1 means a denied name was found. The output shows file and line only.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const termsFile = path.join(root, 'scripts', 'name-scan.terms.json');
const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|eot|mp4|mov|webm|pdf|zip|gz)$/i;

const load = () => JSON.parse(fs.readFileSync(termsFile, 'utf8'));

if (process.argv[2] === '--add') {
  const cfg = load();
  const have = new Set(cfg.hashes);
  const terms = fs.readFileSync(0, 'utf8').split('\n').map((t) => t.trim()).filter(Boolean);
  for (const t of terms) have.add(hashTerm(t, cfg.salt));
  cfg.hashes = [...have].sort();
  fs.writeFileSync(termsFile, JSON.stringify(cfg, null, 2) + '\n');
  console.log(`Deny-list now holds ${cfg.hashes.length} terms.`);
  process.exit(0);
}

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
  .map((f) => path.join(root, f));
const extra = process.argv.slice(2).flatMap((d) => (fs.existsSync(path.resolve(root, d)) ? walk(path.resolve(root, d)) : []));

const cfg = load();
const deny = new Set(cfg.hashes);
if (!deny.size) {
  console.error('Name scan: the deny-list is empty. Refusing to report a clean result.');
  process.exit(1);
}

let found = 0;
let count = 0;
for (const file of new Set([...tracked, ...extra])) {
  const rel = path.relative(root, file);
  if (!fs.existsSync(file)) continue;
  /* File and folder names are checked too. */
  const where = [[rel, 'path']];
  if (!BINARY.test(file)) where.push([fs.readFileSync(file, 'utf8'), 'text']);
  count++;
  for (const [text, kind] of where) {
    for (const hit of scan(text, deny, cfg.salt)) {
      found++;
      console.error(kind === 'path' ? `${rel}: denied name in the file path` : `${rel}:${hit.line}: denied name`);
    }
  }
}

if (found) {
  console.error(`\nName scan failed: ${found} match${found > 1 ? 'es' : ''} in ${count} files.`);
  process.exit(1);
}
console.log(`Name scan clean: ${count} files, ${deny.size} denied terms.`);
